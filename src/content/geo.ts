/**
 * Approximate city-centre coordinates for the itinerary map (app data, not kit content).
 * Used only to place numbered markers; no borders or base map are drawn.
 */
export const CITY_COORDS: Record<string, { lat: number; lon: number }> = {
  W0001: { lat: 39.9, lon: 116.4 }, // 北京
  W0002: { lat: 32.06, lon: 118.8 }, // 南京
  W0004: { lat: 29.12, lon: 110.48 }, // 张家界
  W0005: { lat: 28.85, lon: 109.96 }, // 芙蓉镇
  W0006: { lat: 27.95, lon: 109.6 }, // 凤凰
  W0007: { lat: 25.27, lon: 110.29 }, // 桂林
  W0008: { lat: 24.78, lon: 110.5 }, // 阳朔
  W0009: { lat: 23.13, lon: 113.26 }, // 广州
  W0010: { lat: 23.55, lon: 113.59 }, // 从化
  W0011: { lat: 22.54, lon: 114.06 }, // 深圳
  W0003: { lat: 31.23, lon: 121.47 }, // 上海
};
