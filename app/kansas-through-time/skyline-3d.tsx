"use client";

// A 3D "skyline" of Kansas counties: each county stands on today's outline and rises with the chosen measure.
// Heights ease toward new values when the year or measure changes. Drag to orbit, scroll or pinch to zoom.
// WebGL is optional: if it fails, the page says so and the map view still works.
import { useEffect, useRef, useState } from "react";
import type { MapCounty } from "../kansas-county-map";
import styles from "./through-time.module.css";

/** "M1 2L3 4L5 6Z…" → rings of [x, y] points, as written by scripts/prepare-kansas-county-map.mjs. */
export function pathRings(path: string) {
  return path.split("M").filter(Boolean).map(part => part.replace(/Z$/, "").split("L").map(pair => pair.trim().split(/\s+/).map(Number) as [number, number]));
}

/** Square-root height so a county of 600,000 does not flatten the other 104; never zero, so the map stays readable. */
export const heightFor = (value: number, scaleMax: number) => 2 + Math.sqrt(Math.max(0, value) / scaleMax) * 170;

type Props = { counties: MapCounty[]; heights: Record<string, number | null>; colors: Record<string, string>; scaleMax: number; names: Record<string, string>; unit: string;
  /** How to write a value in the tooltip; default a plain number. Percent layers pass one that adds the % sign. */
  valueText?: (value: number) => string };

export function Skyline3D({ counties, heights, colors, scaleMax, names, unit, valueText = value => new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value) }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ update: (heights: Record<string, number | null>, colors: Record<string, string>, scaleMax: number) => void } | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const latest = useRef({ heights, colors, scaleMax });

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false, cleanup = () => {};
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    void Promise.all([import("three"), import("three/addons/controls/OrbitControls.js")]).then(([THREE, { OrbitControls }]) => {
      if (disposed) return;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); } catch { setFailed(true); return; }
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x101923);
      scene.fog = new THREE.Fog(0x101923, 900, 2200);
      const camera = new THREE.PerspectiveCamera(38, 1, 1, 5000);
      camera.position.set(0, -900, 430);
      camera.up.set(0, 0, 1); // the ground is the XY plane and columns rise along +Z; OrbitControls keeps this up axis
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.domElement.setAttribute("aria-hidden", "true");
      element.append(renderer.domElement);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 250; controls.maxDistance = 1800;
      controls.target.set(0, 0, 20);
      scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x1a2230, 1.6));
      const sun = new THREE.DirectionalLight(0xfff1d6, 2.2); sun.position.set(-400, -500, 900); scene.add(sun);

      // Today's outlines, centred on the origin, y up the screen.
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const rings = counties.map(county => pathRings(county.path));
      for (const parts of rings) for (const ring of parts) for (const [px, py] of ring) { minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py); }
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX + 160, maxY - minY + 160), new THREE.MeshStandardMaterial({ color: 0x131e2a, roughness: 1 }));
      ground.position.z = -0.5; scene.add(ground);

      const columns = counties.map((county, index) => {
        const shapes = rings[index].filter(ring => ring.length >= 3).map(ring => new THREE.Shape(ring.map(([px, py]) => new THREE.Vector2(px - cx, cy - py))));
        const geometry = new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false });
        const material = new THREE.MeshStandardMaterial({ color: 0x257de0, roughness: 0.62, metalness: 0.05 });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.userData.fips = county.fips;
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 30), new THREE.LineBasicMaterial({ color: 0x0b121a, transparent: true, opacity: 0.55 }));
        mesh.add(edges);
        scene.add(mesh);
        return { mesh, material, height: 2, target: 2 };
      });

      const update = (next: Record<string, number | null>, colors: Record<string, string>, max: number) => {
        columns.forEach(column => {
          const fips = column.mesh.userData.fips as string;
          column.target = heightFor(next[fips] ?? 0, max);
          column.material.color.set(colors[fips] ?? "#1c2733");
          if (reduced) column.height = column.target;
        });
      };
      api.current = { update };
      update(latest.current.heights, latest.current.colors, latest.current.scaleMax);

      const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
      const pick = (event: PointerEvent) => {
        const bounds = renderer.domElement.getBoundingClientRect();
        pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
        raycaster.setFromCamera(pointer, camera);
        const hit = raycaster.intersectObjects(columns.map(column => column.mesh), false)[0];
        setPicked(hit ? hit.object.userData.fips as string : null);
      };
      renderer.domElement.addEventListener("pointermove", pick);

      let frame = 0;
      const tick = () => {
        frame = requestAnimationFrame(tick);
        if (document.hidden) return;
        for (const column of columns) {
          column.height += (column.target - column.height) * (reduced ? 1 : 0.12);
          column.mesh.scale.z = column.height;
        }
        controls.update();
        renderer.render(scene, camera);
      };
      const resize = () => {
        const width = Math.max(1, element.clientWidth), height = Math.max(320, Math.min(620, Math.round(width * 0.56)));
        renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix();
      };
      const observer = new ResizeObserver(resize); observer.observe(element); resize(); tick();
      cleanup = () => {
        cancelAnimationFrame(frame); observer.disconnect(); renderer.domElement.removeEventListener("pointermove", pick); controls.dispose();
        for (const column of columns) { column.mesh.geometry.dispose(); column.material.dispose(); }
        renderer.dispose(); renderer.domElement.remove(); api.current = null;
      };
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; cleanup(); };
  }, [counties]);

  useEffect(() => { latest.current = { heights, colors, scaleMax }; api.current?.update(heights, colors, scaleMax); }, [heights, colors, scaleMax]);

  if (failed) return <p className={styles.sceneFallback}>This browser could not start the 3D view (WebGL). The map view shows the same values.</p>;
  return <div className={styles.scene}>
    <div ref={host} className={styles.sceneCanvas} />
    <p className={styles.sceneTip} aria-live="polite">{picked ? <><strong>{names[picked] ?? picked}</strong> · {heights[picked] === null || heights[picked] === undefined ? "no count" : `${valueText(heights[picked]!)} ${unit}`}</> : "Drag to orbit · scroll or pinch to zoom · point at a county to read it"}</p>
  </div>;
}
