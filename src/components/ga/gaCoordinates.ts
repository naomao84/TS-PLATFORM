/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GACalibration, ReferencePoint } from './gaTypes';

export interface TransformMatrix {
  scale: number;
  scaleX: number;
  scaleY: number;
  rotation: number; // radians
  tx: number;
  ty: number;
}

/**
 * 2-Point, 3-Point(L자형 직교), 4-Point Alignment로부터 Affine Matrix (ScaleX, ScaleY, Rotation, Translation) 산출
 * World Coordinate -> Image Pixel Coordinate 매핑
 */
export function getCalibrationTransform(
  calib: GACalibration,
  imgWidth: number,
  imgHeight: number
): TransformMatrix | null {
  if (!calib || !calib.isCalibrated) return null;

  const { pt1, pt2, pt3, pt4, mode } = calib;
  const dImgX = pt2.imgX - pt1.imgX;
  const dImgY = pt2.imgY - pt1.imgY;
  const dImg = Math.hypot(dImgX, dImgY);

  const dWorldX = pt2.worldX - pt1.worldX;
  const dWorldY = pt2.worldY - pt1.worldY;
  const dWorld = Math.hypot(dWorldX, dWorldY);

  if (dWorld < 0.0001 || dImg < 0.0001) return null;

  // 가로 기본 배율 및 도면 기울기 각도
  const scale = dImg / dWorld;
  let scaleX = scale;
  let scaleY = scale;

  const angleImg = Math.atan2(dImgY, dImgX);
  const angleWorld = Math.atan2(dWorldY, dWorldX);
  let rotation = angleImg - angleWorld;

  // 도면 회전 각도가 10도(약 0.17 rad) 이상 차이나면 이는 비스듬한 선분의 실측 길이를 통한 스케일 보정이므로 회전은 0으로 안정화
  if (Math.abs(rotation) > 0.17) {
    rotation = 0;
  }

  // 3-Point 또는 4-Point 모드에서 세로축(높이/폭) 독립 배율 산출
  if ((mode === '3-point' || mode === '4-point') && pt3) {
    const dHeightImg = Math.hypot(pt3.imgX - pt1.imgX, pt3.imgY - pt1.imgY);
    const dHeightWorld = Math.hypot(pt3.worldX - pt1.worldX, pt3.worldY - pt1.worldY);
    if (dHeightWorld > 0.0001 && dHeightImg > 0.0001) {
      scaleY = dHeightImg / dHeightWorld;
    }

    // 4-Point 모드인 경우 2번째 세로 쌍(pt2 <-> pt4)으로 보정
    if (mode === '4-point' && pt4) {
      const dHeightImg2 = Math.hypot(pt4.imgX - pt2.imgX, pt4.imgY - pt2.imgY);
      const dHeightWorld2 = Math.hypot(pt4.worldX - pt2.worldX, pt4.worldY - pt2.worldY);
      if (dHeightWorld2 > 0.0001 && dHeightImg2 > 0.0001) {
        scaleY = (scaleY + dHeightImg2 / dHeightWorld2) / 2;
      }
    }
  } else if (calib.scaleX && calib.scaleY) {
    scaleX = calib.scaleX;
    scaleY = calib.scaleY;
  }

  // Translation: pt1.img = Matrix * pt1.world
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const tx = pt1.imgX - (pt1.worldX * cos - pt1.worldY * sin) * scaleX;
  const ty = pt1.imgY - (pt1.worldX * sin + pt1.worldY * cos) * scaleY;

  return { scale, scaleX, scaleY, rotation, tx, ty };
}

/**
 * 선박 절대 월드 좌표 (World Coord) -> 현재 도면 이미지 픽셀 좌표 (Image Pixel Coord)
 */
export function worldToImage(
  wx: number,
  wy: number,
  calib: GACalibration,
  imgWidth: number,
  imgHeight: number
): { x: number; y: number } {
  const matrix = getCalibrationTransform(calib, imgWidth, imgHeight);
  if (matrix) {
    const cos = Math.cos(matrix.rotation);
    const sin = Math.sin(matrix.rotation);
    const x = (wx * cos - wy * sin) * matrix.scaleX + matrix.tx;
    const y = (wx * sin + wy * cos) * matrix.scaleY + matrix.ty;
    return { x, y };
  }

  // 캘리브레이션 전 Fallback: 정규화 좌표 또는 표준 선체 치수(300m)에 안전 매핑하여 도면 이탈 방지
  const denomX = wx > 10000 ? 300000 : 10000;
  const denomY = Math.abs(wy) > 10000 ? 60000 : 10000;
  return {
    x: Math.max(0, Math.min(imgWidth, (wx / denomX) * imgWidth)),
    y: Math.max(0, Math.min(imgHeight, (Math.abs(wy) / denomY) * imgHeight)),
  };
}

/**
 * 도면 이미지 픽셀 좌표 (Image Pixel Coord) -> 선박 절대 월드 좌표 (World Coord)
 */
export function imageToWorld(
  ix: number,
  iy: number,
  calib: GACalibration,
  imgWidth: number,
  imgHeight: number
): { x: number; y: number } {
  const matrix = getCalibrationTransform(calib, imgWidth, imgHeight);
  if (matrix) {
    const cos = Math.cos(matrix.rotation);
    const sin = Math.sin(matrix.rotation);
    const dx = (ix - matrix.tx) / matrix.scaleX;
    const dy = (iy - matrix.ty) / matrix.scaleY;

    // 역회전
    const wx = dx * cos + dy * sin;
    const wy = -dx * sin + dy * cos;
    return { x: wx, y: wy };
  }

  // Fallback
  return {
    x: (ix / (imgWidth || 1)) * 10000,
    y: (iy / (imgHeight || 1)) * 10000,
  };
}

/**
 * 월드 크기(Width, Height) -> 이미지 픽셀 크기
 */
export function worldSizeToImage(
  wSize: number,
  calib: GACalibration,
  imgWidth: number,
  axis: 'x' | 'y' = 'x'
): number {
  const matrix = getCalibrationTransform(calib, imgWidth, 1000);
  if (matrix) {
    const s = axis === 'y' ? matrix.scaleY : matrix.scaleX;
    return wSize * s;
  }
  return (wSize / 10000) * imgWidth;
}

/**
 * 이미지 픽셀 크기 -> 월드 크기
 */
export function imageSizeToWorld(
  pixelSize: number,
  calib: GACalibration,
  imgWidth: number,
  axis: 'x' | 'y' = 'x'
): number {
  const matrix = getCalibrationTransform(calib, imgWidth, 1000);
  if (matrix) {
    const s = axis === 'y' ? matrix.scaleY : matrix.scaleX;
    return pixelSize / s;
  }
  return (pixelSize / (imgWidth || 1)) * 10000;
}

/**
 * 두 픽셀 좌표 사이의 실제 월드 실측 거리(mm) 및 픽셀 거리 계산
 */
export function calculateMeasuredDistance(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  calib: GACalibration,
  imgWidth: number,
  imgHeight: number
): {
  pixelDist: number;
  deltaXPx: number;
  deltaYPx: number;
  worldDistMm: number;
  deltaXWorldMm: number;
  deltaYWorldMm: number;
} {
  const dxPx = p2.x - p1.x;
  const dyPx = p2.y - p1.y;
  const pixelDist = Math.hypot(dxPx, dyPx);

  const w1 = imageToWorld(p1.x, p1.y, calib, imgWidth, imgHeight);
  const w2 = imageToWorld(p2.x, p2.y, calib, imgWidth, imgHeight);

  const deltaXWorldMm = Math.abs(w2.x - w1.x);
  const deltaYWorldMm = Math.abs(w2.y - w1.y);
  const worldDistMm = Math.hypot(w2.x - w1.x, w2.y - w1.y);

  return {
    pixelDist: Math.round(pixelDist * 10) / 10,
    deltaXPx: Math.round(Math.abs(dxPx)),
    deltaYPx: Math.round(Math.abs(dyPx)),
    worldDistMm: Math.round(worldDistMm),
    deltaXWorldMm: Math.round(deltaXWorldMm),
    deltaYWorldMm: Math.round(deltaYWorldMm),
  };
}
