import { describe, expect, it } from 'vitest';
import {
  ALL_SHAPE_3D_KINDS,
  crossVec3,
  dotVec3,
  getShape3DDefinition,
  projectPoint3D,
  projectShape3D,
  rotatePoint3D,
  subtractVec3,
} from './geometry3d';

describe('geometry3d', () => {
  it('rotates 3D points preserving vector norm and identity at zero angles', () => {
    const p = { x: 0.6, y: -0.4, z: 0.7 };
    const id = rotatePoint3D(p, 0, 0, 0);
    expect(id.x).toBeCloseTo(p.x, 8);
    expect(id.y).toBeCloseTo(p.y, 8);
    expect(id.z).toBeCloseTo(p.z, 8);

    const rot = rotatePoint3D(p, 0.73, -1.15, 0.42);
    const lenBefore = Math.hypot(p.x, p.y, p.z);
    const lenAfter = Math.hypot(rot.x, rot.y, rot.z);
    expect(lenAfter).toBeCloseTo(lenBefore, 8);
  });

  it('applies perspective projection inside bounds and enlarges closer points', () => {
    const bounds = { x: 100, y: 50, width: 200, height: 200 };
    const center = projectPoint3D({ x: 0, y: 0, z: 0 }, bounds);
    expect(center.x).toBeCloseTo(200, 6);
    expect(center.y).toBeCloseTo(150, 6);

    const near = projectPoint3D({ x: 0.5, y: 0, z: 0.5 }, bounds);
    const far = projectPoint3D({ x: 0.5, y: 0, z: -0.5 }, bounds);
    expect(near.x - center.x).toBeGreaterThan(far.x - center.x);
  });

  it('builds outward-facing faces for polyhedra (cube, pyramid, prism, octahedron)', () => {
    const polyhedra = ['cube', 'pyramid', 'prism', 'octahedron'] as const;

    for (const kind of polyhedra) {
      const mesh = getShape3DDefinition(kind);
      expect(mesh.vertices.length).toBeGreaterThanOrEqual(5);
      expect(mesh.faces.length).toBeGreaterThanOrEqual(5);

      for (const face of mesh.faces) {
        const a = mesh.vertices[face.indices[0]];
        const b = mesh.vertices[face.indices[1]];
        const c = mesh.vertices[face.indices[2]];
        const normal = crossVec3(subtractVec3(b, a), subtractVec3(c, a));

        const centroid = face.indices.reduce(
          (acc, idx) => ({
            x: acc.x + mesh.vertices[idx].x / face.indices.length,
            y: acc.y + mesh.vertices[idx].y / face.indices.length,
            z: acc.z + mesh.vertices[idx].z / face.indices.length,
          }),
          { x: 0, y: 0, z: 0 }
        );

        expect(dotVec3(normal, centroid)).toBeGreaterThan(0);
      }
    }
  });

  it('projects all 7 3D shapes with valid coordinates, Z-sorted faces, and visible/hidden edges', () => {
    const bounds = { x: 40, y: 40, width: 220, height: 220 };
    const rotation = { rotX: 0.42, rotY: 0.68, rotZ: 0.08 };

    for (const kind of ALL_SHAPE_3D_KINDS) {
      const projected = projectShape3D(kind, bounds, rotation);
      expect(projected.vertices3D.length).toBeGreaterThan(0);
      expect(projected.vertices2D.length).toBe(projected.vertices3D.length);
      expect(projected.faces.length).toBeGreaterThan(0);
      expect(projected.edges.length).toBeGreaterThan(0);

      for (const pt of projected.vertices2D) {
        expect(Number.isFinite(pt.x)).toBe(true);
        expect(Number.isFinite(pt.y)).toBe(true);
        expect(pt.x).toBeGreaterThanOrEqual(bounds.x);
        expect(pt.x).toBeLessThanOrEqual(bounds.x + bounds.width);
        expect(pt.y).toBeGreaterThanOrEqual(bounds.y);
        expect(pt.y).toBeLessThanOrEqual(bounds.y + bounds.height);
      }

      // Faces must be Z-sorted back-to-front
      for (let i = 1; i < projected.faces.length; i++) {
        expect(projected.faces[i].centerZ).toBeGreaterThanOrEqual(
          projected.faces[i - 1].centerZ - 1e-9
        );
      }

      const visibleEdges = projected.edges.filter((e) => e.visible);
      const hiddenEdges = projected.edges.filter((e) => !e.visible);
      expect(visibleEdges.length).toBeGreaterThan(0);
      expect(hiddenEdges.length).toBeGreaterThan(0);
    }
  });

  it('classifies cube edges into 9 visible and 3 hidden edges at standard isometric tilt', () => {
    const bounds = { x: 0, y: 0, width: 200, height: 200 };
    const projected = projectShape3D('cube', bounds, { rotX: 0.42, rotY: 0.68, rotZ: 0 });
    expect(projected.edges).toHaveLength(12);
    expect(projected.edges.filter((e) => e.visible)).toHaveLength(9);
    expect(projected.edges.filter((e) => !e.visible)).toHaveLength(3);
  });

  it('generates silhouette edges for cylinder and cone, and horizon radius for sphere', () => {
    const bounds = { x: 0, y: 0, width: 200, height: 200 };
    const rot = { rotX: 0.4, rotY: 0.5, rotZ: 0 };

    const cyl = projectShape3D('cylinder', bounds, rot);
    expect(cyl.edges.filter((e) => e.isSilhouette).length).toBe(2);

    const cone = projectShape3D('cone', bounds, rot);
    expect(cone.edges.filter((e) => e.isSilhouette).length).toBe(2);

    const sphere = projectShape3D('sphere', bounds, rot);
    expect(sphere.silhouetteRadius2D).toBeDefined();
    expect(sphere.silhouetteRadius2D!).toBeGreaterThan(40);
  });
});
