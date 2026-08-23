import { IsOptional, IsString, IsUrl, Length } from 'class-validator';

export class CreateTenantDto {
  @IsString()
  @Length(2, 100)
  name: string;

  @IsString()
  @Length(2, 100)
  slug: string;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  description?: string;

  @IsOptional()
  @IsString()
  @Length(0, 200)
  legalName?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  contactEmail?: string;

  @IsOptional()
  @IsString()
  @Length(0, 50)
  contactPhone?: string;

  @IsOptional()
  @IsUrl()
  websiteUrl?: string;

  @IsOptional()
  @IsString()
  @Length(0, 100)
  country?: string;

  @IsOptional()
  @IsString()
  @Length(0, 100)
  state?: string;

  @IsOptional()
  @IsString()
  @Length(0, 100)
  city?: string;

  @IsOptional()
  @IsString()
  @Length(0, 100)
  timezone?: string;
}
