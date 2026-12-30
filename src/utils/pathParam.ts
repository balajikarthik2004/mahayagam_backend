/** Express types a path parameter as possibly repeated; validators prove it is one. */
export const pathParam = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
