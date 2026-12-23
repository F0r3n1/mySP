import React, { useMemo } from 'react';

interface SnellMapOptions {
  width: number;
  height: number;
  bezelFracX: number;
  bezelFracY: number;
  cornerFracX: number;
  cornerFracY: number;
  ior?: number;
}

/**
 * Generates an RGBA PNG data URL encoding a Snell's Law convex-squircle
 * displacement vector field (R = dX, G = dY, neutral midpoint = 128).
 *
 * Uses isotropic aspect-ratio compensation so `primitiveUnits="objectBoundingBox"`
 * produces smooth, proportional pixel-space refraction across cards, bars, docks, and pills.
 */
function generateSnellDisplacementMap({
  width,
  height,
  bezelFracX,
  bezelFracY,
  cornerFracX,
  cornerFracY,
  ior = 1.52,
}: SnellMapOptions): string {
  if (typeof document === 'undefined') return '';

  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    ctx = canvas.getContext('2d');
  } catch {
    return '';
  }

  if (!ctx || typeof ctx.createImageData !== 'function') {
    return '';
  }

  const img = ctx.createImageData(width, height);
  const dxArr = new Float32Array(width * height);
  const dyArr = new Float32Array(width * height);

  const nRatio = 1.0 / ior;
  const isoX = Math.min(1, height / width);
  const isoY = Math.min(1, width / height);
  const rx = Math.max(0.01, cornerFracX * 2);
  const ry = Math.max(0.01, cornerFracY * 2);

  let maxMag = 1e-6;

  for (let py = 0; py < height; py++) {
    const nyCoord = (py + 0.5) / height;
    const sy = Math.abs(nyCoord - 0.5) * 2;

    for (let px = 0; px < width; px++) {
      const nxCoord = (px + 0.5) / width;
      const sx = Math.abs(nxCoord - 0.5) * 2;

      const signX = nxCoord >= 0.5 ? 1 : -1;
      const signY = nyCoord >= 0.5 ? 1 : -1;

      const qx = sx - (1 - rx);
      const qy = sy - (1 - ry);

      let u = 1;
      let dirX = 0;
      let dirY = 0;

      if (qx > 0 && qy > 0) {
        const ex = qx / rx;
        const ey = qy / ry;
        const len = Math.hypot(ex, ey) || 1e-6;
        const distFromEdge = Math.max(0, (1 - len) * Math.min(rx, ry)) * 0.5;
        const cornerBezel = (bezelFracX + bezelFracY) * 0.5;
        u = Math.min(1, Math.max(0, distFromEdge / cornerBezel));
        dirX = (ex / len) * signX;
        dirY = (ey / len) * signY;
      } else {
        const dxEdge = (1 - sx) * 0.5;
        const dyEdge = (1 - sy) * 0.5;
        const ux = dxEdge / bezelFracX;
        const uy = dyEdge / bezelFracY;
        if (ux < uy) {
          u = Math.min(1, Math.max(0, ux));
          dirX = signX;
          dirY = 0;
        } else {
          u = Math.min(1, Math.max(0, uy));
          dirX = 0;
          dirY = signY;
        }
      }

      if (u >= 0.999) continue;

      // Clamp outer singularity at u=0.18 so the convex squircle refraction
      // carries strong, smooth optical power across the full curved bezel width.
      const uc = Math.max(0.18, u);
      const oneMinusU = 1 - uc;
      const inner = Math.max(1e-4, 1 - Math.pow(oneMinusU, 4));
      const slope = Math.pow(oneMinusU, 3) * Math.pow(inner, -0.75);

      const thetaI = Math.atan(slope);
      const sinT = Math.max(-0.999, Math.min(0.999, nRatio * Math.sin(thetaI)));
      const thetaT = Math.asin(sinT);
      const fade = Math.pow(1 - u, 1.35);
      const delta = Math.tan(thetaI - thetaT) * fade;

      // Blend 82% edge-normal Snell vector with 18% subtle radial convex lens curvature
      // so both horizontal and vertical grid lines visibly curve along all bezels.
      const radLen = Math.hypot((nxCoord - 0.5) * 2, (nyCoord - 0.5) * 2) || 1;
      const radX = ((nxCoord - 0.5) * 2) / radLen;
      const radY = ((nyCoord - 0.5) * 2) / radLen;
      const blendX = dirX * 0.82 + radX * 0.18;
      const blendY = dirY * 0.82 + radY * 0.18;

      const idx = py * width + px;
      dxArr[idx] = -blendX * delta * isoX;
      dyArr[idx] = -blendY * delta * isoY;

      const mag = Math.hypot(dxArr[idx], dyArr[idx]);
      if (mag > maxMag) maxMag = mag;
    }
  }

  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    const r = Math.round(128 + (dxArr[i] / maxMag) * 127);
    const g = Math.round(128 + (dyArr[i] / maxMag) * 127);
    img.data[p] = r < 0 ? 0 : r > 255 ? 255 : r;
    img.data[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
    img.data[p + 2] = 128;
    img.data[p + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

interface ChromaticFilterProps {
  id: string;
  mapUrl: string;
  scales: readonly [number, number, number];
}

const ChromaticRefractionFilter: React.FC<ChromaticFilterProps> = ({ id, mapUrl, scales }) => {
  if (!mapUrl) {
    return <filter id={id} />;
  }

  const [scaleR, scaleG, scaleB] = scales;

  return (
    <filter
      id={id}
      filterUnits="objectBoundingBox"
      primitiveUnits="objectBoundingBox"
      x="0"
      y="0"
      width="1"
      height="1"
      colorInterpolationFilters="sRGB"
    >
      <feImage href={mapUrl} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" />

      <feDisplacementMap
        in="SourceGraphic"
        in2="map"
        scale={scaleR}
        xChannelSelector="R"
        yChannelSelector="G"
        result="dispR"
      />
      <feColorMatrix
        in="dispR"
        type="matrix"
        values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
        result="chanR"
      />

      <feDisplacementMap
        in="SourceGraphic"
        in2="map"
        scale={scaleG}
        xChannelSelector="R"
        yChannelSelector="G"
        result="dispG"
      />
      <feColorMatrix
        in="dispG"
        type="matrix"
        values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
        result="chanG"
      />

      <feDisplacementMap
        in="SourceGraphic"
        in2="map"
        scale={scaleB}
        xChannelSelector="R"
        yChannelSelector="G"
        result="dispB"
      />
      <feColorMatrix
        in="dispB"
        type="matrix"
        values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
        result="chanB"
      />

      <feBlend in="chanR" in2="chanG" mode="screen" result="chanRG" />
      <feBlend in="chanRG" in2="chanB" mode="screen" />
    </filter>
  );
};

/**
 * Global SVG optical filter engine for Apple-style Liquid Glass refraction.
 * Positioned off-screen at 1x1px without `display: none` or `opacity: 0` so
 * Chromium/Electron `backdrop-filter: url(#...)` always resolves and composites it.
 */
export const LiquidGlassDefs: React.FC = () => {
  const maps = useMemo(() => {
    return {
      card: generateSnellDisplacementMap({
        width: 256,
        height: 256,
        bezelFracX: 0.14,
        bezelFracY: 0.14,
        cornerFracX: 0.12,
        cornerFracY: 0.12,
      }),
      bar: generateSnellDisplacementMap({
        width: 512,
        height: 128,
        bezelFracX: 0.055,
        bezelFracY: 0.34,
        cornerFracX: 0.045,
        cornerFracY: 0.42,
      }),
      dock: generateSnellDisplacementMap({
        width: 128,
        height: 512,
        bezelFracX: 0.34,
        bezelFracY: 0.055,
        cornerFracX: 0.42,
        cornerFracY: 0.045,
      }),
      pill: generateSnellDisplacementMap({
        width: 256,
        height: 96,
        bezelFracX: 0.14,
        bezelFracY: 0.40,
        cornerFracX: 0.20,
        cornerFracY: 0.49,
      }),
    };
  }, []);

  return (
    <svg
      aria-hidden="true"
      width={1}
      height={1}
      focusable="false"
      style={{
        position: 'fixed',
        left: -9999,
        top: -9999,
        width: 1,
        height: 1,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <defs>
        <ChromaticRefractionFilter id="liquid-glass-refract" mapUrl={maps.card} scales={[0.138, 0.132, 0.126]} />
        <ChromaticRefractionFilter id="liquid-glass-bar" mapUrl={maps.bar} scales={[0.232, 0.225, 0.218]} />
        <ChromaticRefractionFilter id="liquid-glass-dock" mapUrl={maps.dock} scales={[0.232, 0.225, 0.218]} />
        <ChromaticRefractionFilter id="liquid-glass-pill" mapUrl={maps.pill} scales={[0.218, 0.210, 0.202]} />
      </defs>
    </svg>
  );
};
