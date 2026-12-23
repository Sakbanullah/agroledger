import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { PayOwnerSettlementDto } from './dto/pay-owner-settlement.dto';

/** InnoDB deadlock (1213), lock wait timeout (1205), Prisma's deadlock code. */
function isRetryableLockError(error: unknown): boolean {
  let current: unknown = error;
  for (
    let depth = 0;
    depth < 5 && current !== null && typeof current === 'object';
    depth += 1
  ) {
    const code = 'code' in current ? current.code : undefined;
    const errno = 'errno' in current ? current.errno : undefined;
    const meta = 'meta' in current ? current.meta : undefined;
    const metaCode =
      meta !== null && typeof meta === 'object' && 'code' in meta
        ? meta.code
        : undefined;
    const numericCode = Number(metaCode ?? errno);

    if (
      code === 'P2034' ||
      code === 'ER_LOCK_DEADLOCK' ||
      code === 'ER_LOCK_WAIT_TIMEOUT' ||
      numericCode === 1213 ||
      numericCode === 1205
    ) {
      return true;
    }
    current = 'cause' in current ? current.cause : undefined;
  }
  return false;
}

// =========================================================
// OWNER SETTLEMENT (Sawit RELATIVE owner share payment)
//
// Domain TERPISAH dari rubber worker Settlement
// (src/settlements). Workflow Karet tidak diubah di sini.
// =========================================================

@Injectable()
export class OwnerSettlementsService {
  constructor(private readonly prisma: PrismaService) {}

  // =========================================================
  // FIND ALL
  // =========================================================

  async findAll() {
    return this.prisma.ownerSettlement.findMany({
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        owner: true,
        sale: {
          include: {
            farm: true,
            commodity: true,
          },
        },
      },
    });
  }

  // =========================================================
  // FIND ONE
  // =========================================================

  async findOne(id: number) {
    const settlement = await this.prisma.ownerSettlement.findUnique({
      where: {
        id,
      },
      include: {
        owner: true,
        sale: {
          include: {
            farm: true,
            commodity: true,
          },
        },
      },
    });

    if (!settlement) {
      throw new NotFoundException('Owner settlement tidak ditemukan');
    }

    return settlement;
  }

  // =========================================================
  // PAY OWNER SETTLEMENT
  //
  // Aturan cashflow (docs/CASHFLOW-RULES.md):
  // - Owner share yang belum dibayar = kewajiban kepada
  //   pemilik kebun RELATIVE.
  // - Setiap pembayaran = SATU MoneyTransaction OUT
  //   sebesar pembayaran aktual (bukan outstanding total).
  // - TIDAK membuat MoneyTransaction IN.
  // - Gross sale, commission, dan ownerShare di Sale TIDAK
  //   diubah oleh pembayaran.
  // =========================================================

  async payOwnerSettlement(
    id: number,
    payOwnerSettlementDto: PayOwnerSettlementDto,
  ) {
    const payment = payOwnerSettlementDto.amount;

    if (payment <= 0) {
      throw new BadRequestException('Nominal pembayaran harus lebih dari 0');
    }

    return this.prisma.$transaction(
      async (tx) => {
        // -------------------------------------------------
        // GET SETTLEMENT + SALE (row-locked)
        //
        // FOR UPDATE memastikan dua concurrent payment
        // tidak membaca outstanding yang sama (stale read).
        // Request kedua menunggu lock sampai request pertama
        // commit, lalu membaca outstanding terbaru.
        // -------------------------------------------------

        // Resolve the parent sale first, then lock in the global order
        // (src/common/lock-order.ts): Sale, then OwnerSettlement. A concurrent
        // cancelSale takes the Sale lock too, so a payment can never interleave
        // with (or land against) a cancellation.
        const existing = await tx.ownerSettlement.findUnique({
          where: { id },
          select: { saleId: true },
        });

        if (!existing) {
          throw new NotFoundException('Owner settlement tidak ditemukan');
        }

        const lockedSale = await tx.$queryRaw<Array<{ id: number }>>`
          SELECT id FROM Sale WHERE id = ${existing.saleId} FOR UPDATE
        `;

        if (lockedSale.length !== 1) {
          throw new NotFoundException('Sale tidak ditemukan');
        }

        const locked = await tx.$queryRaw<
          Array<{ id: number }>
        >`SELECT id FROM OwnerSettlement WHERE id = ${id} FOR UPDATE`;

        if (locked.length === 0) {
          throw new NotFoundException('Owner settlement tidak ditemukan');
        }

        const settlement = await tx.ownerSettlement.findUnique({
          where: {
            id,
          },
          include: {
            owner: true,
            sale: true,
          },
        });

        if (!settlement) {
          throw new NotFoundException('Owner settlement tidak ditemukan');
        }

        const sale = await tx.sale.findUnique({
          where: { id: existing.saleId },
        });

        if (sale && sale.status === 'CANCELLED') {
          throw new BadRequestException(
            'Sale sudah dibatalkan. Owner settlement tidak dapat dibayar.',
          );
        }

        // -------------------------------------------------
        // TIDAK BOLEH BAYAR YANG SUDAH LUNAS
        // -------------------------------------------------

        if (settlement.status === 'COMPLETED') {
          throw new BadRequestException(
            'Owner settlement sudah lunas dan tidak dapat dibayar lagi',
          );
        }

        const ownerShareAmount = Number(settlement.ownerShareAmount);
        const settledAmount = Number(settlement.settledAmount);
        const outstandingAmount = Number(settlement.outstandingAmount);

        // -------------------------------------------------
        // VALIDATE PAYMENT <= OUTSTANDING
        // (outstanding terbaru dari pembayaran sebelumnya)
        // -------------------------------------------------

        if (payment > outstandingAmount) {
          throw new BadRequestException(
            `Pembayaran (${payment}) melebihi sisa kewajiban (${outstandingAmount})`,
          );
        }

        // -------------------------------------------------
        // HITUNG TOTAL BARU
        // -------------------------------------------------

        const newSettledAmount = settledAmount + payment;
        const newOutstandingAmount = ownerShareAmount - newSettledAmount;

        const isLunas = newOutstandingAmount <= 0;
        const newStatus = isLunas ? 'COMPLETED' : 'PARTIAL';

        // -------------------------------------------------
        // UPDATE SETTLEMENT
        // Tidak mengubah ownerShareAmount (invariant).
        // -------------------------------------------------

        await tx.ownerSettlement.update({
          where: {
            id,
          },
          data: {
            settledAmount: newSettledAmount,
            outstandingAmount: newOutstandingAmount,
            status: newStatus,
          },
        });

        // -------------------------------------------------
        // CREATE MONEY OUT (cash keluar dari kas user)
        // farmId = source/origin farm dari Sale.
        // Tidak membuat MoneyTransaction IN.
        // -------------------------------------------------

        await tx.moneyTransaction.create({
          data: {
            type: 'OUT',
            category: 'OWNER_SETTLEMENT',
            amount: payment,
            transactionDate: new Date(),
            description: `Pembayaran owner share ${settlement.owner.name} (Sale #${settlement.saleId})`,
            referenceType: 'OWNER_SETTLEMENT',
            referenceId: settlement.id,
            farmId: settlement.sale.farmId,
          },
        });

        // -------------------------------------------------
        // RETURN SETTLEMENT TERBARU
        // -------------------------------------------------

        return tx.ownerSettlement.findUnique({
          where: {
            id,
          },
          include: {
            owner: true,
            sale: {
              include: {
                farm: true,
                commodity: true,
              },
            },
          },
        });
      },
      {
        isolationLevel: 'ReadCommitted',
      },
    );
  }
}
