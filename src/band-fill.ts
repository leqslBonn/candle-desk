import type {
  IChartApi, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time,
} from 'lightweight-charts';

// Points with different `group` values are filled separately, so a band that resets (VWAP each day) is not bridged.
export interface BandPoint { time: Time; upper: number; lower: number; group?: number }

// Shades the area between two prices, the way TradingView fills Bollinger Bands and the RSI 30–70 range.
// `points` returns the band per bar; `fixed` shades one constant range across the whole pane instead.
export class BandFill implements ISeriesPrimitive<Time> {
  private chart?: IChartApi;
  private series?: ISeriesApi<SeriesType>;
  private readonly view: IPrimitivePaneView;

  constructor(private readonly color: string, private readonly source: { points?: () => readonly BandPoint[]; fixed?: [number, number] }) {
    this.view = {
      zOrder: () => 'bottom',
      renderer: () => ({
        draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          const series = this.series;
          const chart = this.chart;
          if (!series || !chart) return;
          context.fillStyle = this.color;
          if (this.source.fixed) {
            const [low, high] = this.source.fixed.map((price) => series.priceToCoordinate(price));
            if (low === null || high === null) return;
            context.fillRect(0, Math.min(low, high), mediaSize.width, Math.abs(low - high));
            return;
          }
          const scale = chart.timeScale();
          let top: [number, number][] = [];
          let bottom: [number, number][] = [];
          let group: number | undefined;
          const flush = () => {
            if (top.length > 1) {
              context.beginPath();
              top.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
              for (let index = bottom.length - 1; index >= 0; index--) context.lineTo(...bottom[index]);
              context.closePath();
              context.fill();
            }
            top = [];
            bottom = [];
          };
          for (const point of this.source.points?.() ?? []) {
            if (point.group !== group) flush();
            group = point.group;
            const x = scale.timeToCoordinate(point.time);
            const upper = series.priceToCoordinate(point.upper);
            const lower = series.priceToCoordinate(point.lower);
            if (x === null || upper === null || lower === null) continue;
            top.push([x, upper]);
            bottom.push([x, lower]);
          }
          flush();
        }),
      }),
    };
  }

  attached({ chart, series }: SeriesAttachedParameter<Time>) {
    this.chart = chart;
    this.series = series;
  }

  detached() {
    this.chart = undefined;
    this.series = undefined;
  }

  paneViews() {
    return [this.view];
  }
}
