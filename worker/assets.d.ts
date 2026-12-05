declare module 'virtual:candle-assets' {
  const assets: Record<string, { body: string; mime: string; binary: boolean }>;
  export default assets;
}
