export interface VolumeProfileSettings {
  rows: number;
  valueArea: number;
  width: number;
  levels: boolean;
}

export const defaultVolumeProfile: VolumeProfileSettings = { rows: 36, valueArea: 70, width: 26, levels: true };

export function validVolumeProfile(value: unknown): value is VolumeProfileSettings {
  if (!value || typeof value !== 'object') return false;
  const { rows, valueArea, width, levels } = value as VolumeProfileSettings;
  return Number.isInteger(rows) && rows >= 8 && rows <= 100
    && Number.isInteger(valueArea) && valueArea >= 50 && valueArea <= 99
    && Number.isInteger(width) && width >= 10 && width <= 45 && typeof levels === 'boolean';
}

interface VolumeBar { open: number; close: number; high: number; low: number; volume: number }
export interface ProfileRow { low: number; high: number; up: number; down: number }
export interface Profile {
  rows: ProfileRow[];
  peak: number;
  peakVolume: number;
  valueLow: number;
  valueHigh: number;
}

const total = (row?: ProfileRow) => row ? row.up + row.down : -1;

export function buildVolumeProfile(bars: readonly VolumeBar[], tick: number,
  { rows, valueArea }: VolumeProfileSettings): Profile | undefined {
  let low = Infinity;
  let high = -Infinity;
  for (const bar of bars) {
    low = Math.min(low, bar.low);
    high = Math.max(high, bar.high);
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) return;
  const flat = high === low;
  const base = flat ? low - tick / 2 : low;
  const count = flat ? 1 : Math.max(1, Math.min(rows, Math.ceil((high - low) / tick)));
  const step = flat ? tick : (high - low) / count;
  if (!(step > 0)) return;
  const profileRows: ProfileRow[] = Array.from({ length: count }, (_, index) => ({
    low: base + step * index, high: base + step * (index + 1), up: 0, down: 0,
  }));
  const priceIndex = (price: number) => Math.max(0, Math.min(count - 1, Math.floor((price - base) / step)));
  let totalVolume = 0;
  for (const bar of bars) {
    if (!(bar.volume > 0)) continue;
    totalVolume += bar.volume;
    const direction = bar.close > bar.open ? 'up' : 'down';
    const first = priceIndex(bar.low);
    const last = priceIndex(bar.high);
    if (first === last) {
      profileRows[first][direction] += bar.volume;
      continue;
    }
    for (let index = first; index <= last; index++) {
      const row = profileRows[index];
      const overlap = Math.min(row.high, bar.high) - Math.max(row.low, bar.low);
      if (overlap > 0) row[direction] += bar.volume * (overlap / (bar.high - bar.low));
    }
  }
  if (totalVolume <= 0) return;

  let peak = 0;
  for (let i = 1; i < count; i++) if (total(profileRows[i]) > total(profileRows[peak])) peak = i;
  const peakVolume = total(profileRows[peak]);
  let remaining = totalVolume * valueArea / 100 - peakVolume;
  let valueLow = peak;
  let valueHigh = peak;
  while (remaining > 0 && (valueLow > 0 || valueHigh < count - 1)) {
    const below = total(profileRows[valueLow - 1]);
    const above = total(profileRows[valueHigh + 1]);
    const addAbove = above > below || (above === below && valueHigh - peak <= peak - valueLow);
    const next = addAbove ? above : below;
    if (next > remaining + totalVolume * 1e-12) break;
    if (addAbove) valueHigh++;
    else valueLow--;
    remaining -= next;
  }
  return { rows: profileRows, peak, peakVolume, valueLow, valueHigh };
}
