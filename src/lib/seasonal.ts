export type SeasonalEffect = 'snow' | 'fireworks';

export function seasonalEffectFor(date: Date): SeasonalEffect | null {
  if (date.getMonth() !== 11) return null;
  return date.getDate() === 31 ? 'fireworks' : 'snow';
}
