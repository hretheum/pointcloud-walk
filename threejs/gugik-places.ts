// The three places of the GUGiK lab: mood, facade rhythm and the walk (local metres: x east, y north, from the crop
// centre). Paths follow real streets read off the scan's top view (gugik/tools/gugik_proc.py overview).
import type { PlaceCfg } from './gugik-place'

export const PLACES: Record<string, PlaceCfg> = {
  slask: {
    id: 'slask', name: 'Nikiszowiec, Katowice', label: 'Nikiszowiec w Katowicach jako chmura punktów ze skanu GUGiK',
    // red brick, warm: arched windows, storeys of about 3.3 m, a high plinth
    wall: [0.34, 0.13, 0.08], roofC: [0.16, 0.09, 0.07], groundC: [0.13, 0.11, 0.1], vegC: [0.04, 0.09, 0.04], rgbMix: 0.35,
    storey: 3.3, pitch: 2.9, winW: 1.15, winH: 1.75, sill: 0.95, plinth: 0.9, arch: 0.25, courses: 0.3,
    path: [[-95.9, 74.9], [26.5, -93.3], [22.5, -96.3], [-99.9, 71.9]], square: [60, 100], routeC: [-10, 10], routeR: 150,
    ground: { road: 'setts', walk: 'slabs', sett: [0.2, 0.17, 0.15], asphalt: [0.11, 0.11, 0.12], slab: [0.17, 0.16, 0.15], kerb: [0.3, 0.28, 0.25] }, eye: 3.2, ahead: 30, lean: 0.12, tallEye: 6,
    // desktop: Eryk's tuning (13.12); phones: the same mood, lighter (fewer facade points), a bit lower and closer
    defaults: {
      desktop: { gain: 0.65, light: 2.5, decay: 2, facade: 2, ambient: 0.6, veins: 2.5, eye: 14, tilt: -13, scan: 2, plants: 2.5, veg: 1 },
      phone: { gain: 0.7, light: 2.5, decay: 2, facade: 1.4, ambient: 0.6, veins: 1.8, eye: 10, tilt: -12, scan: 2, plants: 2, veg: 1 },
    },
    credit: 'GUGiK, dane pomiarowe LIDAR 2023 (arkusze 6.129.30.09.3, 6.129.30.14.1)',
  },
  'nowa-huta': {
    id: 'nowa-huta', name: 'Nowa Huta, Kraków', label: 'Plac Centralny i Aleja Róż w Nowej Hucie jako chmura punktów ze skanu GUGiK',
    // socrealist blocks: pale ochre-grey render, a tall rusticated ground floor, regular big windows, a heavy cornice
    wall: [0.46, 0.41, 0.32], roofC: [0.15, 0.14, 0.13], groundC: [0.15, 0.15, 0.15], vegC: [0.04, 0.09, 0.04], rgbMix: 0,
    storey: 3.4, pitch: 3.3, winW: 1.45, winH: 1.85, sill: 0.95, plinth: 1.6, arch: 0, joints: [3.3, 3.4],
    path: [[-60, -40], [60, -40], [60, 40], [-60, 40]], square: [23, 38], routeC: [10, 30], routeR: 170,
    ground: { road: 'asphalt', walk: 'slabs', sett: [0.17, 0.16, 0.15], asphalt: [0.1, 0.1, 0.11], slab: [0.17, 0.17, 0.16], kerb: [0.28, 0.27, 0.25] },
    eye: 3.2, ahead: 40, lean: 0, tallEye: 6,
    defaults: {
      desktop: { gain: 0.9, light: 2.5, decay: 2, facade: 2, ambient: 0.6, veins: 2.5, eye: 14, tilt: -13, scan: 2, plants: 2.5, veg: 1, wander: 0.35 },
      phone: { gain: 0.85, light: 2.5, decay: 2, facade: 1.4, ambient: 0.6, veins: 1.8, eye: 10, tilt: -12, scan: 2, plants: 2, veg: 1, wander: 0.35 },
    },
    credit: 'GUGiK, dane pomiarowe LIDAR 2021 (arkusze 7.125.12.07, 7.125.12.08)',
  },
  brodno: {
    id: 'brodno', name: 'Bródno, Warszawa', label: 'Bloki z wielkiej płyty na Bródnie jako chmura punktów ze skanu GUGiK',
    // large-panel slabs: cold grey concrete, panel joints, ribbon-like rows of identical windows, low storeys
    wall: [0.36, 0.38, 0.42], roofC: [0.13, 0.13, 0.14], groundC: [0.13, 0.13, 0.14], vegC: [0.04, 0.09, 0.04], rgbMix: 0.15,
    storey: 2.8, pitch: 3.6, winW: 1.5, winH: 1.4, sill: 0.9, plinth: 0.6, arch: 0, joints: [3.6, 2.8],
    path: [[-60, -40], [60, -40], [60, 40], [-60, 40]], square: [0, 0], routeC: [0, 0], routeR: 175,
    ground: { road: 'asphalt', walk: 'slabs', sett: [0.17, 0.16, 0.15], asphalt: [0.1, 0.1, 0.11], slab: [0.16, 0.16, 0.16], kerb: [0.27, 0.27, 0.27] },
    eye: 3.2, ahead: 40, lean: 0.15, tallEye: 6,
    defaults: {
      desktop: { gain: 0.85, light: 2.5, decay: 2, facade: 2, ambient: 0.6, veins: 2.5, eye: 14, tilt: -13, scan: 2, plants: 2.5, veg: 1 },
      phone: { gain: 0.85, light: 2.5, decay: 2, facade: 1.4, ambient: 0.6, veins: 1.8, eye: 10, tilt: -12, scan: 2, plants: 2, veg: 1 },
    },
    credit: 'GUGiK, dane pomiarowe LIDAR 2022 (arkusze 7.175.21.22.3, 7.174.21.02.1)',
  },
  lodz: {
    id: 'lodz', name: 'Księży Młyn, Łódź', label: 'Księży Młyn w Łodzi jako chmura punktów ze skanu GUGiK',
    // workers' brick familoki and the Scheibler mill: warm brick, segmental-arched windows, brick paving and setts
    wall: [0.36, 0.15, 0.09], roofC: [0.16, 0.1, 0.08], groundC: [0.13, 0.11, 0.1], vegC: [0.04, 0.09, 0.04], rgbMix: 0.35,
    storey: 3.6, pitch: 2.6, winW: 1.1, winH: 1.8, sill: 0.95, plinth: 0.7, arch: 0.22, courses: 0.3,
    path: [[-60, -40], [60, -40], [60, 40], [-60, 40]], square: [-40, -30], routeC: [-30, -20], routeR: 130,
    ground: { road: 'setts', walk: 'bricks', sett: [0.2, 0.17, 0.15], asphalt: [0.11, 0.11, 0.12], slab: [0.17, 0.16, 0.15], kerb: [0.3, 0.28, 0.25] },
    eye: 3.2, ahead: 30, lean: 0.12, tallEye: 6,
    defaults: {
      // desktop: Eryk's /lodz tuning (13.12; his route seed stays random per load)
      desktop: { gain: 1.1, light: 2.5, decay: 2, facade: 2, ambient: 0.9, veins: 2.5, eye: 14, tilt: -13, scan: 2, plants: 2.5, veg: 1, turnRate: 0.7, grain: 2, seed: 54, mutants: 0.2 },
      phone: { gain: 1.0, light: 2.5, decay: 2, facade: 1.4, ambient: 0.9, veins: 1.8, eye: 10, tilt: -12, scan: 2, plants: 2, veg: 1, turnRate: 0.7, grain: 1.2, seed: 54, mutants: 0.2 },
    },
    credit: 'GUGiK, dane pomiarowe LIDAR 2024 (arkusze 6.163.33.20.1, 6.163.33.19.2)',
  },
  corbero: {
    id: 'corbero', name: 'Espai Xavier Corberó, Esplugues de Llobregat', label: 'The Corberó complex in Esplugues de Llobregat as a point cloud from the ICGC airborne scan',
    // white-concrete arches and vaults, warm ember windows; airborne data: roofs, courtyards and pools, no interiors
    wall: [0.5, 0.49, 0.46], roofC: [0.2, 0.2, 0.19], groundC: [0.15, 0.14, 0.13], vegC: [0.04, 0.09, 0.04], rgbMix: 0.3,
    storey: 3.6, pitch: 3.0, winW: 1.3, winH: 2.4, sill: 0.4, plinth: 0.5, arch: 0.6,
    path: [[-40, -40], [40, -40], [40, 40], [-40, 40]], square: [0, 0], routeC: [0, 0], routeR: 120, foot: true,
    ground: { road: 'slabs', walk: 'slabs', sett: [0.2, 0.18, 0.16], asphalt: [0.11, 0.11, 0.12], slab: [0.22, 0.21, 0.2], kerb: [0.32, 0.31, 0.29] },
    eye: 3.2, ahead: 25, lean: 0.1, tallEye: 6,
    defaults: {
      desktop: { gain: 0.75, light: 2.5, decay: 2, facade: 2, ambient: 0.6, veins: 2.5, eye: 9, tilt: -13, scan: 2, plants: 2.5, veg: 1, speed: 2.2 },
      phone: { gain: 0.8, light: 2.5, decay: 2, facade: 1.4, ambient: 0.6, veins: 1.8, eye: 8, tilt: -12, scan: 2, plants: 2, veg: 1, speed: 2.2 },
    },
    credit: 'ICGC Territorial LiDAR v3.1 (2021–2023), tile 423581',
    source: 'Data: ICGC (Institut Cartogràfic i Geològic de Catalunya), CC BY 4.0 · Territorial LiDAR v3.1, 2021–2023',
  },
  yoyogi: {
    id: 'yoyogi', name: 'Yoyogi National Gymnasium, Tokyo', label: 'Kenzō Tange’s Yoyogi National Gymnasium in Tokyo as a point cloud from the Tokyo Metropolitan Government airborne scan',
    // raw board-marked concrete and the dark steel of the suspended roofs; the park’s trees round it
    wall: [0.42, 0.41, 0.39], roofC: [0.2, 0.21, 0.23], groundC: [0.14, 0.14, 0.14], vegC: [0.04, 0.09, 0.04], rgbMix: 0.35,
    storey: 4.2, pitch: 4.5, winW: 2.2, winH: 2.2, sill: 0.6, plinth: 1.2, arch: 0, joints: [4.5, 4.2],
    path: [[-40, -40], [40, -40], [40, 40], [-40, 40]], square: [0, 0], routeC: [0, 0], routeR: 140, foot: true,
    ground: { road: 'slabs', walk: 'slabs', sett: [0.18, 0.17, 0.16], asphalt: [0.11, 0.11, 0.12], slab: [0.2, 0.2, 0.19], kerb: [0.3, 0.3, 0.29] },
    eye: 3.2, ahead: 35, lean: 0.1, tallEye: 6,
    defaults: {
      desktop: { gain: 0.8, light: 2.5, decay: 2, facade: 2, ambient: 0.6, veins: 2.5, eye: 12, tilt: -13, scan: 2, plants: 2.5, veg: 1 },
      phone: { gain: 0.85, light: 2.5, decay: 2, facade: 1.4, ambient: 0.6, veins: 1.8, eye: 9, tilt: -12, scan: 2, plants: 2, veg: 1 },
    },
    credit: 'TMG 2024 airborne LiDAR, sheets 09LD2629, 2720, 2639, 2730',
    source: 'Data: Tokyo Metropolitan Government, Digital Service Bureau (東京都デジタルサービス局), CC BY 4.0 · 2024 airborne LiDAR',
  },
  'tokyo-cathedral': {
    id: 'tokyo-cathedral', name: 'St. Mary’s Cathedral, Tokyo', label: 'Kenzō Tange’s St. Mary’s Cathedral in Tokyo as a point cloud from the Tokyo Metropolitan Government airborne scan',
    // stainless steel cladding, bright and cold, with warm ember windows below; tall narrow slits of light
    wall: [0.5, 0.52, 0.55], roofC: [0.5, 0.52, 0.56], noWalls: { c: [70, 3], r: 45 }, groundC: [0.14, 0.14, 0.14], vegC: [0.04, 0.09, 0.04], rgbMix: 0.3,
    storey: 3.6, pitch: 3.2, winW: 0.8, winH: 2.8, sill: 0.6, plinth: 0.6, arch: 0,
    path: [[-40, -40], [40, -40], [40, 40], [-40, 40]], square: [70, 3], routeC: [45, 0], routeR: 95, foot: true,
    ground: { road: 'asphalt', walk: 'slabs', sett: [0.18, 0.17, 0.16], asphalt: [0.11, 0.11, 0.12], slab: [0.2, 0.2, 0.19], kerb: [0.3, 0.3, 0.29] },
    eye: 3.2, ahead: 30, lean: 0.1, tallEye: 6,
    defaults: {
      desktop: { gain: 0.75, light: 2.5, decay: 2, facade: 2, ambient: 0.6, veins: 2.5, eye: 12, tilt: -13, scan: 2, plants: 2.5, veg: 1, speed: 2.4 },
      phone: { gain: 0.8, light: 2.5, decay: 2, facade: 1.4, ambient: 0.6, veins: 1.8, eye: 9, tilt: -12, scan: 2, plants: 2, veg: 1, speed: 2.4 },
    },
    credit: 'TMG 2024 airborne LiDAR, sheet 09LD0755',
    source: 'Data: Tokyo Metropolitan Government, Digital Service Bureau (東京都デジタルサービス局), CC BY 4.0 · 2024 airborne LiDAR',
  },
  cumbernauld: {
    id: 'cumbernauld', name: 'Cumbernauld Town Centre, Scotland', label: 'The Cumbernauld Town Centre megastructure as a point cloud from the Scottish Government airborne lidar',
    // grey board-marked concrete decks, ribbon windows of shuttered units, a cold Scottish night
    wall: [0.4, 0.41, 0.42], roofC: [0.18, 0.19, 0.2], groundC: [0.13, 0.13, 0.14], vegC: [0.04, 0.09, 0.04], rgbMix: 0.25,
    storey: 3.4, pitch: 3.0, winW: 2.6, winH: 1.3, sill: 1.0, plinth: 0.8, arch: 0, joints: [6.0, 3.4],
    path: [[-40, -40], [40, -40], [40, 40], [-40, 40]], square: [40, 20], routeC: [20, 10], routeR: 140, foot: true,
    ground: { road: 'asphalt', walk: 'slabs', sett: [0.18, 0.17, 0.16], asphalt: [0.11, 0.11, 0.12], slab: [0.18, 0.18, 0.18], kerb: [0.28, 0.28, 0.28] },
    eye: 3.2, ahead: 30, lean: 0.1, tallEye: 6,
    defaults: {
      desktop: { gain: 0.85, light: 2.5, decay: 2, facade: 2, ambient: 0.6, veins: 2.5, eye: 12, tilt: -13, scan: 2, plants: 2.5, veg: 1 },
      phone: { gain: 0.9, light: 2.5, decay: 2, facade: 1.4, ambient: 0.6, veins: 1.8, eye: 9, tilt: -12, scan: 2, plants: 2, veg: 1 },
    },
    credit: 'Lidar for Scotland Phase 3, tile NS7574',
    source: 'Contains public sector information licensed under the Open Government Licence v3.0 · Lidar for Scotland Phase 3, Crown copyright Scottish Government, SEPA and Fugro (2020)',
  },
}
