import {
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateSaleDto {
  @IsInt()
  @Min(1)
  farmId: number;

  @IsInt()
  @Min(1)
  commodityId: number;

  @IsDateString()
  saleDate: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  pricePerKg?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalWeightKg?: number;

  @IsOptional()
  @IsString()
  buyerName?: string;

  // Sale lifecycle starts at PENDING. CONFIRMED/COMPLETED are reached only
  // through confirmSale/settleSale so the money rows are always written.
  @IsOptional()
  @IsIn(['PENDING'])
  status?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}