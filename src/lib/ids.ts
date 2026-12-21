import { AppError } from './errors';
import { fieldString } from './form-data';

export function parseId(raw: string, entity: string): number {
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new AppError('not_found', 404, `${entity} not found`);
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id)) {
    throw new AppError('not_found', 404, `${entity} not found`);
  }
  return id;
}

export function parseFormId(
  formData: FormData,
  key: string,
  entity: string,
): number {
  return parseId(fieldString(formData, key).trim(), entity);
}
