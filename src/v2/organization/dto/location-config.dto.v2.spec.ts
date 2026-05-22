import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { LocationConfigDtoV2 } from './location-config.dto.v2';

describe('LocationConfigDtoV2', () => {
  const toDto = (plain: Record<string, unknown>) => plainToInstance(LocationConfigDtoV2, plain);

  it('should pass when enforceOfficeCheckin is false (no coords needed)', async () => {
    const dto = toDto({ enforceOfficeCheckin: false });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('should pass when enforceOfficeCheckin is true with valid coords', async () => {
    const dto = toDto({
      enforceOfficeCheckin: true,
      latitude: 18.5824222,
      longitude: 73.7260936,
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('should pass with optional allowedRadiusMeters', async () => {
    const dto = toDto({
      enforceOfficeCheckin: true,
      latitude: 18.5824222,
      longitude: 73.7260936,
      allowedRadiusMeters: 200,
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('should fail when enforceOfficeCheckin is true but latitude is missing', async () => {
    const dto = toDto({
      enforceOfficeCheckin: true,
      longitude: 73.7260936,
    });
    const errors = await validate(dto);
    const latError = errors.find((e) => e.property === 'latitude');
    expect(latError).toBeDefined();
  });

  it('should fail when enforceOfficeCheckin is true but longitude is missing', async () => {
    const dto = toDto({
      enforceOfficeCheckin: true,
      latitude: 18.5824222,
    });
    const errors = await validate(dto);
    const lngError = errors.find((e) => e.property === 'longitude');
    expect(lngError).toBeDefined();
  });

  it('should fail when allowedRadiusMeters is below 10', async () => {
    const dto = toDto({
      enforceOfficeCheckin: true,
      latitude: 18.5824222,
      longitude: 73.7260936,
      allowedRadiusMeters: 5,
    });
    const errors = await validate(dto);
    const radiusError = errors.find((e) => e.property === 'allowedRadiusMeters');
    expect(radiusError).toBeDefined();
  });

  it('should not require latitude/longitude when enforceOfficeCheckin is false', async () => {
    const dto = toDto({ enforceOfficeCheckin: false });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('should fail when enforceOfficeCheckin is missing (not a boolean)', async () => {
    const dto = toDto({});
    const errors = await validate(dto);
    const boolError = errors.find((e) => e.property === 'enforceOfficeCheckin');
    expect(boolError).toBeDefined();
  });
});
