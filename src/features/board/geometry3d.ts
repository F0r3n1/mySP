import type { BoardShape3DElement, Shape3DKind } from '../../types/domain';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface BoundsRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Shape3DRotation {
  rotX: number;
  rotY: number;
  rotZ: number;
}

export interface Shape3DMeshFace {
  indices: number[];
  /** Used to exclude interior triangulation seams when drawing silhouette-only curved solids */
  smoothGroup?: string;
}

export interface Shape3DMeshEdge {
  from: number;
  to: number;
  /** Adjacent face indices used for topological visibility (front vs hidden dashed edge) */
  adjacentFaces: number[];
}

export interface Shape3DMesh {
  kind: Shape3DKind;
  vertices: Vec3[];
  faces: Shape3DMeshFace[];
  edges: Shape3DMeshEdge[];
  /** For curved solids (cylinder/cone), seam rings where silhouette edges are generated dynamically */
  silhouettePairs?: Array<{
    topIndex: number;
    bottomIndex: number;
    leftFaceIndex: number;
    rightFaceIndex: number;
  }>;
  /** For sphere: orthogonal great-circle loops whose segments get front/back normal visibility */
  greatCircleLoops?: number[][];
  sphereRadius?: number;
}

export interface ProjectedFace {
  points: Vec2[];
  normal: Vec3;
  centerZ: number;
  lightIntensity: number;
  isFront: boolean;
  smoothGroup?: string;
}

export interface ProjectedEdge {
  from: Vec2;
  to: Vec2;
  fromIndex: number;
  toIndex: number;
  visible: boolean;
  avgZ: number;
  isSilhouette?: boolean;
}

export interface ProjectedShape3D {
  kind: Shape3DKind;
  vertices3D: Vec3[];
  vertices2D: Vec2[];
  faces: ProjectedFace[];
  edges: ProjectedEdge[];
  center2D: Vec2;
  bounds: BoundsRect;
  silhouetteRadius2D?: number;
}

export const SHAPE_3D_LABELS: Record<Shape3DKind, string> = {
  cube: 'Куб',
  pyramid: 'Пирамида',
  prism: 'Призма',
  cylinder: 'Цилиндр',
  cone: 'Конус',
  sphere: 'Сфера',
  octahedron: 'Октаэдр',
};

export const ALL_SHAPE_3D_KINDS: Shape3DKind[] = [
  'cube',
  'pyramid',
  'prism',
  'cylinder',
  'cone',
  'sphere',
  'octahedron',
];

const DEFAULT_FOCAL_LENGTH = 4.2;
const LIGHT_DIR: Vec3 = normalizeVec3({ x: -0.45, y: 0.72, z: 0.53 });

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-9) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function subtractVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Rotates a 3D point using intrinsic/extrinsic XYZ Euler angles (radians).
 */
export function rotatePoint3D(point: Vec3, rotX: number, rotY: number, rotZ: number): Vec3 {
  const cx = Math.cos(rotX);
  const sx = Math.sin(rotX);
  const y1 = point.y * cx - point.z * sx;
  const z1 = point.y * sx + point.z * cx;
  const x1 = point.x;

  const cy = Math.cos(rotY);
  const sy = Math.sin(rotY);
  const x2 = x1 * cy + z1 * sy;
  const z2 = -x1 * sy + z1 * cy;
  const y2 = y1;

  const cz = Math.cos(rotZ);
  const sz = Math.sin(rotZ);
  const x3 = x2 * cz - y2 * sz;
  const y3 = x2 * sz + y2 * cz;
  const z3 = z2;

  return { x: x3, y: y3, z: z3 };
}

/**
 * Perspective projection of a 3D point (centered at origin, +Y up, +Z toward camera)
 * into 2D screen/world coordinates inside `bounds`.
 */
export function projectPoint3D(
  point: Vec3,
  bounds: BoundsRect,
  focalLength: number = DEFAULT_FOCAL_LENGTH
): Vec2 {
  const safeFocal = Math.max(2.0, focalLength);
  const denom = Math.max(0.5, safeFocal - point.z);
  const perspective = safeFocal / denom;
  const scale = Math.min(bounds.width, bounds.height) * 0.36;
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;

  return {
    x: cx + point.x * perspective * scale,
    y: cy - point.y * perspective * scale,
  };
}

function buildCubeMesh(): Shape3DMesh {
  const s = 0.58;
  const vertices: Vec3[] = [
    { x: -s, y: -s, z: s }, // 0 front-bottom-left
    { x: s, y: -s, z: s }, // 1 front-bottom-right
    { x: s, y: s, z: s }, // 2 front-top-right
    { x: -s, y: s, z: s }, // 3 front-top-left
    { x: -s, y: -s, z: -s }, // 4 back-bottom-left
    { x: s, y: -s, z: -s }, // 5 back-bottom-right
    { x: s, y: s, z: -s }, // 6 back-top-right
    { x: -s, y: s, z: -s }, // 7 back-top-left
  ];

  // Outward CCW winding
  const faces: Shape3DMeshFace[] = [
    { indices: [0, 1, 2, 3] }, // 0 front (+Z)
    { indices: [5, 4, 7, 6] }, // 1 back (-Z)
    { indices: [3, 2, 6, 7] }, // 2 top (+Y)
    { indices: [4, 5, 1, 0] }, // 3 bottom (-Y)
    { indices: [1, 5, 6, 2] }, // 4 right (+X)
    { indices: [4, 0, 3, 7] }, // 5 left (-X)
  ];

  const edges: Shape3DMeshEdge[] = [
    { from: 0, to: 1, adjacentFaces: [0, 3] },
    { from: 1, to: 2, adjacentFaces: [0, 4] },
    { from: 2, to: 3, adjacentFaces: [0, 2] },
    { from: 3, to: 0, adjacentFaces: [0, 5] },
    { from: 4, to: 5, adjacentFaces: [1, 3] },
    { from: 5, to: 6, adjacentFaces: [1, 4] },
    { from: 6, to: 7, adjacentFaces: [1, 2] },
    { from: 7, to: 4, adjacentFaces: [1, 5] },
    { from: 0, to: 4, adjacentFaces: [3, 5] },
    { from: 1, to: 5, adjacentFaces: [3, 4] },
    { from: 2, to: 6, adjacentFaces: [2, 4] },
    { from: 3, to: 7, adjacentFaces: [2, 5] },
  ];

  return { kind: 'cube', vertices, faces, edges };
}

function buildPyramidMesh(): Shape3DMesh {
  const b = 0.66;
  const yBase = -0.54;
  const yTop = 0.72;
  const vertices: Vec3[] = [
    { x: -b, y: yBase, z: b }, // 0 front-left
    { x: b, y: yBase, z: b }, // 1 front-right
    { x: b, y: yBase, z: -b }, // 2 back-right
    { x: -b, y: yBase, z: -b }, // 3 back-left
    { x: 0, y: yTop, z: 0 }, // 4 apex
  ];

  const faces: Shape3DMeshFace[] = [
    { indices: [3, 2, 1, 0] }, // 0 base (-Y)
    { indices: [0, 1, 4] }, // 1 front
    { indices: [1, 2, 4] }, // 2 right
    { indices: [2, 3, 4] }, // 3 back
    { indices: [3, 0, 4] }, // 4 left
  ];

  const edges: Shape3DMeshEdge[] = [
    { from: 0, to: 1, adjacentFaces: [0, 1] },
    { from: 1, to: 2, adjacentFaces: [0, 2] },
    { from: 2, to: 3, adjacentFaces: [0, 3] },
    { from: 3, to: 0, adjacentFaces: [0, 4] },
    { from: 0, to: 4, adjacentFaces: [1, 4] },
    { from: 1, to: 4, adjacentFaces: [1, 2] },
    { from: 2, to: 4, adjacentFaces: [2, 3] },
    { from: 3, to: 4, adjacentFaces: [3, 4] },
  ];

  return { kind: 'pyramid', vertices, faces, edges };
}

function buildPrismMesh(): Shape3DMesh {
  const r = 0.72;
  const h = 0.58;
  const halfSqrt3 = Math.sqrt(3) / 2;
  const vertices: Vec3[] = [
    // Bottom triangle (y = -h)
    { x: 0, y: -h, z: r }, // 0 bottom-front
    { x: r * halfSqrt3, y: -h, z: -r * 0.5 }, // 1 bottom-right
    { x: -r * halfSqrt3, y: -h, z: -r * 0.5 }, // 2 bottom-left
    // Top triangle (y = +h)
    { x: 0, y: h, z: r }, // 3 top-front
    { x: r * halfSqrt3, y: h, z: -r * 0.5 }, // 4 top-right
    { x: -r * halfSqrt3, y: h, z: -r * 0.5 }, // 5 top-left
  ];

  const faces: Shape3DMeshFace[] = [
    { indices: [0, 2, 1] }, // 0 bottom (-Y)
    { indices: [3, 4, 5] }, // 1 top (+Y)
    { indices: [0, 1, 4, 3] }, // 2 front-right
    { indices: [1, 2, 5, 4] }, // 3 back
    { indices: [2, 0, 3, 5] }, // 4 front-left
  ];

  const edges: Shape3DMeshEdge[] = [
    { from: 0, to: 1, adjacentFaces: [0, 2] },
    { from: 1, to: 2, adjacentFaces: [0, 3] },
    { from: 2, to: 0, adjacentFaces: [0, 4] },
    { from: 3, to: 4, adjacentFaces: [1, 2] },
    { from: 4, to: 5, adjacentFaces: [1, 3] },
    { from: 5, to: 3, adjacentFaces: [1, 4] },
    { from: 0, to: 3, adjacentFaces: [2, 4] },
    { from: 1, to: 4, adjacentFaces: [2, 3] },
    { from: 2, to: 5, adjacentFaces: [3, 4] },
  ];

  return { kind: 'prism', vertices, faces, edges };
}

function buildOctahedronMesh(): Shape3DMesh {
  const s = 0.88;
  const vertices: Vec3[] = [
    { x: 0, y: s, z: 0 }, // 0 top
    { x: 0, y: -s, z: 0 }, // 1 bottom
    { x: 0, y: 0, z: s }, // 2 front
    { x: s, y: 0, z: 0 }, // 3 right
    { x: 0, y: 0, z: -s }, // 4 back
    { x: -s, y: 0, z: 0 }, // 5 left
  ];

  const faces: Shape3DMeshFace[] = [
    { indices: [2, 3, 0] }, // 0 top-front-right
    { indices: [3, 4, 0] }, // 1 top-back-right
    { indices: [4, 5, 0] }, // 2 top-back-left
    { indices: [5, 2, 0] }, // 3 top-front-left
    { indices: [3, 2, 1] }, // 4 bot-front-right
    { indices: [4, 3, 1] }, // 5 bot-back-right
    { indices: [5, 4, 1] }, // 6 bot-back-left
    { indices: [2, 5, 1] }, // 7 bot-front-left
  ];

  const edges: Shape3DMeshEdge[] = [
    { from: 2, to: 3, adjacentFaces: [0, 4] },
    { from: 3, to: 4, adjacentFaces: [1, 5] },
    { from: 4, to: 5, adjacentFaces: [2, 6] },
    { from: 5, to: 2, adjacentFaces: [3, 7] },
    { from: 0, to: 2, adjacentFaces: [0, 3] },
    { from: 0, to: 3, adjacentFaces: [0, 1] },
    { from: 0, to: 4, adjacentFaces: [1, 2] },
    { from: 0, to: 5, adjacentFaces: [2, 3] },
    { from: 1, to: 2, adjacentFaces: [4, 7] },
    { from: 1, to: 3, adjacentFaces: [4, 5] },
    { from: 1, to: 4, adjacentFaces: [5, 6] },
    { from: 1, to: 5, adjacentFaces: [6, 7] },
  ];

  return { kind: 'octahedron', vertices, faces, edges };
}

function buildCylinderMesh(): Shape3DMesh {
  const segments = 32;
  const r = 0.64;
  const h = 0.68;
  const vertices: Vec3[] = [];

  // 0..segments-1 = top ring, segments..2*segments-1 = bottom ring
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    vertices.push({ x: r * Math.cos(theta), y: h, z: -r * Math.sin(theta) });
  }
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    vertices.push({ x: r * Math.cos(theta), y: -h, z: -r * Math.sin(theta) });
  }

  const faces: Shape3DMeshFace[] = [];
  // Face 0: top cap (+Y)
  faces.push({ indices: Array.from({ length: segments }, (_, i) => i), smoothGroup: 'cap-top' });
  // Face 1: bottom cap (-Y)
  faces.push({
    indices: Array.from({ length: segments }, (_, i) => segments + (segments - 1 - i)),
    smoothGroup: 'cap-bottom',
  });

  // Faces 2..2+segments-1: lateral quads
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    faces.push({
      indices: [segments + i, segments + next, next, i],
      smoothGroup: 'lateral',
    });
  }

  const edges: Shape3DMeshEdge[] = [];
  const silhouettePairs: Shape3DMesh['silhouettePairs'] = [];

  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    const lateralFaceIdx = 2 + i;
    const prevLateralFaceIdx = 2 + ((i - 1 + segments) % segments);

    // Top rim edge
    edges.push({ from: i, to: next, adjacentFaces: [0, lateralFaceIdx] });
    // Bottom rim edge
    edges.push({ from: segments + i, to: segments + next, adjacentFaces: [1, lateralFaceIdx] });
    // Candidate vertical silhouette generator
    silhouettePairs.push({
      topIndex: i,
      bottomIndex: segments + i,
      leftFaceIndex: prevLateralFaceIdx,
      rightFaceIndex: lateralFaceIdx,
    });
  }

  return { kind: 'cylinder', vertices, faces, edges, silhouettePairs };
}

function buildConeMesh(): Shape3DMesh {
  const segments = 32;
  const r = 0.68;
  const yBase = -0.62;
  const yApex = 0.78;
  const vertices: Vec3[] = [];

  // 0..segments-1 = base ring, segments = apex
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    vertices.push({ x: r * Math.cos(theta), y: yBase, z: -r * Math.sin(theta) });
  }
  const apexIndex = segments;
  vertices.push({ x: 0, y: yApex, z: 0 });

  const faces: Shape3DMeshFace[] = [];
  // Face 0: base cap (-Y)
  faces.push({
    indices: Array.from({ length: segments }, (_, i) => segments - 1 - i),
    smoothGroup: 'cap-base',
  });

  // Faces 1..segments: lateral triangles
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    faces.push({
      indices: [i, next, apexIndex],
      smoothGroup: 'lateral',
    });
  }

  const edges: Shape3DMeshEdge[] = [];
  const silhouettePairs: Shape3DMesh['silhouettePairs'] = [];

  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    const latFaceIdx = 1 + i;
    const prevLatFaceIdx = 1 + ((i - 1 + segments) % segments);

    edges.push({ from: i, to: next, adjacentFaces: [0, latFaceIdx] });
    silhouettePairs.push({
      topIndex: apexIndex,
      bottomIndex: i,
      leftFaceIndex: prevLatFaceIdx,
      rightFaceIndex: latFaceIdx,
    });
  }

  return { kind: 'cone', vertices, faces, edges, silhouettePairs };
}

function buildSphereMesh(): Shape3DMesh {
  const radius = 0.82;
  const latBands = 10;
  const lonSectors = 20;
  const vertices: Vec3[] = [];
  const faces: Shape3DMeshFace[] = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const phi = (lat / latBands) * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    for (let lon = 0; lon < lonSectors; lon++) {
      const theta = (lon / lonSectors) * Math.PI * 2;
      vertices.push({
        x: radius * sinPhi * Math.cos(theta),
        y: radius * cosPhi,
        z: -radius * sinPhi * Math.sin(theta),
      });
    }
  }

  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonSectors; lon++) {
      const nextLon = (lon + 1) % lonSectors;
      const a = lat * lonSectors + lon;
      const b = lat * lonSectors + nextLon;
      const c = (lat + 1) * lonSectors + nextLon;
      const d = (lat + 1) * lonSectors + lon;
      if (lat === 0) {
        faces.push({ indices: [a, d, c], smoothGroup: 'sphere' });
      } else if (lat === latBands - 1) {
        faces.push({ indices: [a, d, b], smoothGroup: 'sphere' });
      } else {
        faces.push({ indices: [a, d, c, b], smoothGroup: 'sphere' });
      }
    }
  }

  // Orthogonal great circles for crisp geometric textbook wireframe + hidden back arcs
  const ringSegments = 36;
  const greatCircleLoops: number[][] = [];
  const addGreatCircle = (pointAt: (theta: number) => Vec3) => {
    const loop: number[] = [];
    for (let i = 0; i < ringSegments; i++) {
      const idx = vertices.length;
      vertices.push(pointAt((i / ringSegments) * Math.PI * 2));
      loop.push(idx);
    }
    greatCircleLoops.push(loop);
  };

  // Equator (XZ)
  addGreatCircle((t) => ({ x: radius * Math.cos(t), y: 0, z: radius * Math.sin(t) }));
  // Prime meridian (XY)
  addGreatCircle((t) => ({ x: radius * Math.cos(t), y: radius * Math.sin(t), z: 0 }));
  // Secondary meridian (YZ)
  addGreatCircle((t) => ({ x: 0, y: radius * Math.sin(t), z: radius * Math.cos(t) }));

  const edges: Shape3DMeshEdge[] = [];
  for (const loop of greatCircleLoops) {
    for (let i = 0; i < loop.length; i++) {
      edges.push({
        from: loop[i],
        to: loop[(i + 1) % loop.length],
        adjacentFaces: [],
      });
    }
  }

  return {
    kind: 'sphere',
    vertices,
    faces,
    edges,
    greatCircleLoops,
    sphereRadius: radius,
  };
}

const MESH_CACHE: Partial<Record<Shape3DKind, Shape3DMesh>> = {};

export function getShape3DDefinition(kind: Shape3DKind): Shape3DMesh {
  if (MESH_CACHE[kind]) {
    return MESH_CACHE[kind]!;
  }
  let mesh: Shape3DMesh;
  switch (kind) {
    case 'cube':
      mesh = buildCubeMesh();
      break;
    case 'pyramid':
      mesh = buildPyramidMesh();
      break;
    case 'prism':
      mesh = buildPrismMesh();
      break;
    case 'cylinder':
      mesh = buildCylinderMesh();
      break;
    case 'cone':
      mesh = buildConeMesh();
      break;
    case 'sphere':
      mesh = buildSphereMesh();
      break;
    case 'octahedron':
      mesh = buildOctahedronMesh();
      break;
  }
  MESH_CACHE[kind] = mesh;
  return mesh;
}

/**
 * Computes full 3D rotation, perspective projection, face normals, Z-sorting,
 * and visible vs hidden (dashed) edge classification for any of the 7 3D shapes.
 */
export function projectShape3D(
  kind: Shape3DKind,
  bounds: BoundsRect,
  rotation: Shape3DRotation,
  focalLength: number = DEFAULT_FOCAL_LENGTH
): ProjectedShape3D {
  const mesh = getShape3DDefinition(kind);
  const safeFocal = Math.max(2.0, focalLength);
  const cameraPos: Vec3 = { x: 0, y: 0, z: safeFocal };

  const vertices3D = mesh.vertices.map((v) =>
    rotatePoint3D(v, rotation.rotX, rotation.rotY, rotation.rotZ)
  );
  const vertices2D = vertices3D.map((v) => projectPoint3D(v, bounds, safeFocal));

  const faceFrontFlags: boolean[] = [];
  const projectedFaces: ProjectedFace[] = [];

  for (const face of mesh.faces) {
    const pts3D = face.indices.map((idx) => vertices3D[idx]);
    const pts2D = face.indices.map((idx) => vertices2D[idx]);

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const p of pts3D) {
      cx += p.x;
      cy += p.y;
      cz += p.z;
    }
    const invLen = 1 / pts3D.length;
    const centroid: Vec3 = { x: cx * invLen, y: cy * invLen, z: cz * invLen };

    const e1 = subtractVec3(pts3D[1], pts3D[0]);
    const e2 = subtractVec3(pts3D[2], pts3D[0]);
    const normal = normalizeVec3(crossVec3(e1, e2));
    const toCamera = subtractVec3(cameraPos, centroid);
    const isFront = dotVec3(normal, toCamera) > 0;
    const lightIntensity = Math.max(0.18, Math.min(1, 0.36 + 0.64 * Math.max(0, dotVec3(normal, LIGHT_DIR))));

    faceFrontFlags.push(isFront);
    projectedFaces.push({
      points: pts2D,
      normal,
      centerZ: centroid.z,
      lightIntensity,
      isFront,
      smoothGroup: face.smoothGroup,
    });
  }

  // Sort back-to-front (smaller z is farther away)
  const sortedFaces = [...projectedFaces].sort((a, b) => a.centerZ - b.centerZ);

  const edges: ProjectedEdge[] = [];

  if (kind === 'sphere' && mesh.greatCircleLoops) {
    for (const loop of mesh.greatCircleLoops) {
      for (let i = 0; i < loop.length; i++) {
        const fromIndex = loop[i];
        const toIndex = loop[(i + 1) % loop.length];
        const p1 = vertices3D[fromIndex];
        const p2 = vertices3D[toIndex];
        const mid: Vec3 = {
          x: (p1.x + p2.x) * 0.5,
          y: (p1.y + p2.y) * 0.5,
          z: (p1.z + p2.z) * 0.5,
        };
        const normal = normalizeVec3(mid);
        const visible = dotVec3(normal, subtractVec3(cameraPos, mid)) > 0;
        edges.push({
          from: vertices2D[fromIndex],
          to: vertices2D[toIndex],
          fromIndex,
          toIndex,
          visible,
          avgZ: mid.z,
        });
      }
    }
  } else {
    for (const edge of mesh.edges) {
      const visible = edge.adjacentFaces.some((fIdx) => faceFrontFlags[fIdx]);
      const avgZ = (vertices3D[edge.from].z + vertices3D[edge.to].z) * 0.5;
      edges.push({
        from: vertices2D[edge.from],
        to: vertices2D[edge.to],
        fromIndex: edge.from,
        toIndex: edge.to,
        visible,
        avgZ,
      });
    }

    if (mesh.silhouettePairs) {
      for (const pair of mesh.silhouettePairs) {
        const leftFront = faceFrontFlags[pair.leftFaceIndex];
        const rightFront = faceFrontFlags[pair.rightFaceIndex];
        if (leftFront !== rightFront) {
          const avgZ = (vertices3D[pair.topIndex].z + vertices3D[pair.bottomIndex].z) * 0.5;
          edges.push({
            from: vertices2D[pair.topIndex],
            to: vertices2D[pair.bottomIndex],
            fromIndex: pair.topIndex,
            toIndex: pair.bottomIndex,
            visible: true,
            avgZ,
            isSilhouette: true,
          });
        }
      }
    }
  }

  let silhouetteRadius2D: number | undefined;
  if (kind === 'sphere' && mesh.sphereRadius) {
    const r = mesh.sphereRadius;
    const scale = Math.min(bounds.width, bounds.height) * 0.36;
    silhouetteRadius2D = ((r * safeFocal) / Math.sqrt(Math.max(0.25, safeFocal * safeFocal - r * r))) * scale;
  }

  return {
    kind,
    vertices3D,
    vertices2D,
    faces: sortedFaces,
    edges,
    center2D: {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    },
    bounds,
    silhouetteRadius2D,
  };
}

function parseColorWithAlpha(color: string, alpha: number): string {
  const hex = color.trim();
  const sixHex = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (sixHex) {
    const num = parseInt(sixHex[1], 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  const threeHex = /^#([0-9a-fA-F]{3})$/.exec(hex);
  if (threeHex) {
    const [r, g, b] = threeHex[1].split('').map((c) => parseInt(c + c, 16));
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  return color;
}

/**
 * Renders a 3D shape element cleanly onto a 2D Canvas context:
 * - Translucent shaded polygon faces (back-to-front) when wireframeOnly is false
 * - Dashed hidden back edges when showHiddenEdges is true
 * - Crisp solid front edges & silhouette arcs
 */
export function drawShape3D(
  ctx: CanvasRenderingContext2D,
  shape: BoardShape3DElement,
  theme: 'light' | 'dark' = 'light'
): ProjectedShape3D {
  const projected = projectShape3D(
    shape.kind,
    { x: shape.x, y: shape.y, width: shape.width, height: shape.height },
    { rotX: shape.rotX, rotY: shape.rotY, rotZ: shape.rotZ }
  );

  ctx.save();

  // 1. Translucent shaded faces (Painter's order)
  if (!shape.wireframeOnly) {
    const baseFillHex = shape.strokeColor || (theme === 'dark' ? '#C8CBD2' : '#946646');
    for (const face of projected.faces) {
      if (face.points.length < 3) continue;
      // For smooth curved shapes, draw front faces cleanly to prevent overlapping transparency seams
      if ((shape.kind === 'cylinder' || shape.kind === 'cone' || shape.kind === 'sphere') && !face.isFront) {
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(face.points[0].x, face.points[0].y);
      for (let i = 1; i < face.points.length; i++) {
        ctx.lineTo(face.points[i].x, face.points[i].y);
      }
      ctx.closePath();

      const alpha = face.isFront
        ? 0.08 + face.lightIntensity * 0.16
        : 0.03 + face.lightIntensity * 0.05;
      ctx.fillStyle = parseColorWithAlpha(baseFillHex, alpha);
      ctx.fill();
    }
  }

  // 2. Hidden back edges (dashed textbook geometry lines)
  if (shape.showHiddenEdges) {
    ctx.save();
    ctx.strokeStyle = parseColorWithAlpha(shape.strokeColor, 0.42);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 5]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const edge of projected.edges) {
      if (edge.visible) continue;
      ctx.moveTo(edge.from.x, edge.from.y);
      ctx.lineTo(edge.to.x, edge.to.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 3. Front visible edges
  ctx.strokeStyle = shape.strokeColor;
  ctx.lineWidth = 2.1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const edge of projected.edges) {
    if (!edge.visible) continue;
    ctx.moveTo(edge.from.x, edge.from.y);
    ctx.lineTo(edge.to.x, edge.to.y);
  }
  ctx.stroke();

  // 4. Outer perspective horizon circle for sphere
  if (shape.kind === 'sphere' && projected.silhouetteRadius2D) {
    ctx.beginPath();
    ctx.arc(
      projected.center2D.x,
      projected.center2D.y,
      projected.silhouetteRadius2D,
      0,
      Math.PI * 2
    );
    ctx.strokeStyle = shape.strokeColor;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // 5. Crisp textbook vertex points on polyhedra
  if (
    shape.kind === 'cube' ||
    shape.kind === 'pyramid' ||
    shape.kind === 'prism' ||
    shape.kind === 'octahedron'
  ) {
    ctx.fillStyle = shape.strokeColor;
    for (const pt of projected.vertices2D) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  return projected;
}
