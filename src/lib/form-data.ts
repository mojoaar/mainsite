export function fieldString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

export function collectSubmittedValues(
  formData: FormData,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === 'string') values[key] = value;
  }
  for (const repeated of ['enabledSections', 'socialPlatform', 'socialUrl']) {
    const all = formData.getAll(repeated).map(String);
    if (all.length > 0) {
      values[repeated] = JSON.stringify(
        repeated === 'enabledSections' ? all.filter(Boolean) : all,
      );
    }
  }
  return values;
}
