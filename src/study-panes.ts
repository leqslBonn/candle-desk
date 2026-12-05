import { PriceScaleMode, type IChartApi } from 'lightweight-charts';

export function balanceStudyPanes(chart: IChartApi, added?: number) {
  const panes = chart.panes();
  const scale = added === undefined ? undefined : panes[added]?.priceScale('right');
  scale?.applyOptions({
    mode: PriceScaleMode.Normal, invertScale: false, autoScale: true,
    scaleMargins: { top: 0.12, bottom: 0.12 },
  });
  panes.forEach((pane, index) => pane.setStretchFactor(index === 0 ? 3.8 : 1));
}
