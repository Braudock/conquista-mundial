import { geoArea, geoNaturalEarth1, geoPath, type GeoProjection } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Feature, Geometry } from "geojson";

export interface MapCountryFeature {
  owner: string | null;
  feature: Feature<Geometry>;
}

export interface MapPaint {
  fillFor: (owner: string | null) => string;
  highlight: Set<string>;
  selected: string | null;
}

export class WorldMap {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private pick: HTMLCanvasElement;
  private pickCtx: CanvasRenderingContext2D;
  private features: MapCountryFeature[] = [];
  private projection: GeoProjection;
  private width = 0;
  private height = 0;
  private scale = 1;
  private panX = 0;
  private panY = 0;
  private paint: MapPaint = {
    fillFor: () => "#8d8474",
    highlight: new Set(),
    selected: null,
  };
  private dragging = false;
  private moved = false;
  private lastX = 0;
  private lastY = 0;
  private pinchDist = 0;
  onPick: ((owner: string | null) => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas indisponível");
    this.ctx = ctx;
    this.pick = document.createElement("canvas");
    const pickCtx = this.pick.getContext("2d", { willReadFrequently: true });
    if (!pickCtx) throw new Error("Canvas de seleção indisponível");
    this.pickCtx = pickCtx;
    this.projection = geoNaturalEarth1();
    this.bind();
  }

  async load(topoUrl: string, owners: Array<string | null>): Promise<void> {
    const response = await fetch(topoUrl);
    const topology = (await response.json()) as Topology<{ countries: GeometryCollection }>;
    const collection = feature(topology, topology.objects.countries);
    this.features = collection.features.map((item, index) => ({
      owner: owners[index] ?? null,
      feature: cleanFeature(item as Feature<Geometry>),
    }));
    this.resize();
  }

  setPaint(paint: MapPaint): void {
    this.paint = paint;
    this.draw();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.pick.width = this.width;
    this.pick.height = this.height;
    this.projection.fitExtent(
      [
        [8, 8],
        [this.width - 8, this.height - 8],
      ],
      { type: "Sphere" },
    );
    this.draw();
  }

  camera(): { scale: number; panX: number; panY: number } {
    return { scale: this.scale, panX: this.panX, panY: this.panY };
  }

  restoreCamera(camera: { scale: number; panX: number; panY: number }): void {
    this.scale = camera.scale;
    this.panX = camera.panX;
    this.panY = camera.panY;
    this.draw();
  }

  focus(lon: number, lat: number): void {
    const point = this.projection([lon, lat]);
    if (!point) return;
    this.scale = Math.max(this.scale, 2.4);
    this.panX = this.width / 2 - point[0] * this.scale;
    this.panY = this.height / 2 - point[1] * this.scale;
    this.draw();
  }

  private bind(): void {
    this.canvas.addEventListener("pointerdown", (event) => {
      this.canvas.setPointerCapture(event.pointerId);
      this.dragging = true;
      this.moved = false;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!this.dragging) return;
      const dx = event.clientX - this.lastX;
      const dy = event.clientY - this.lastY;
      if (Math.hypot(dx, dy) > 3) this.moved = true;
      this.panX += dx;
      this.panY += dy;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      this.draw();
    });
    this.canvas.addEventListener("pointerup", (event) => {
      this.dragging = false;
      if (!this.moved) this.pickAt(event.clientX, event.clientY);
    });
    this.canvas.addEventListener("pointercancel", () => {
      this.dragging = false;
    });
    this.canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const factor = event.deltaY < 0 ? 1.12 : 0.9;
        this.zoomAt(event.clientX, event.clientY, factor);
      },
      { passive: false },
    );
    this.canvas.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length === 2) {
          this.pinchDist = touchDistance(event);
        }
      },
      { passive: true },
    );
    this.canvas.addEventListener(
      "touchmove",
      (event) => {
        if (event.touches.length !== 2) return;
        event.preventDefault();
        const dist = touchDistance(event);
        if (this.pinchDist > 0) {
          const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
          const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2;
          this.zoomAt(midX, midY, dist / this.pinchDist);
        }
        this.pinchDist = dist;
        this.moved = true;
      },
      { passive: false },
    );
    window.addEventListener("resize", () => this.resize());
  }

  private zoomAt(clientX: number, clientY: number, factor: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const next = Math.min(12, Math.max(1, this.scale * factor));
    const real = next / this.scale;
    this.panX = x - (x - this.panX) * real;
    this.panY = y - (y - this.panY) * real;
    this.scale = next;
    this.draw();
  }

  private pickAt(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.floor(clientX - rect.left);
    const y = Math.floor(clientY - rect.top);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const pixel = this.pickCtx.getImageData(x, y, 1, 1).data;
    const index = pixel[0] + pixel[1] * 256 + pixel[2] * 65536 - 1;
    if (index < 0 || index >= this.features.length) {
      this.onPick?.(null);
      return;
    }
    this.onPick?.(this.features[index].owner);
  }

  private draw(): void {
    if (!this.width || !this.features.length) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    const ocean = ctx.createLinearGradient(0, 0, 0, this.height);
    ocean.addColorStop(0, "#0a2433");
    ocean.addColorStop(1, "#071820");
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.scale, this.scale);

    const path = geoPath(this.projection, ctx);
    ctx.beginPath();
    path({ type: "Sphere" });
    ctx.fillStyle = "#0c2c3c";
    ctx.fill();

    for (const item of this.features) {
      ctx.beginPath();
      path(item.feature);
      ctx.fillStyle = this.paint.fillFor(item.owner);
      ctx.fill();
    }

    ctx.lineJoin = "round";
    for (const item of this.features) {
      ctx.beginPath();
      path(item.feature);
      ctx.strokeStyle = "rgba(8, 18, 24, 0.55)";
      ctx.lineWidth = 0.6 / this.scale;
      ctx.stroke();
    }
    for (const item of this.features) {
      if (!item.owner) continue;
      const hot = this.paint.highlight.has(item.owner);
      const selected = this.paint.selected === item.owner;
      if (!hot && !selected) continue;
      ctx.beginPath();
      path(item.feature);
      ctx.strokeStyle = selected ? "#f3e0b0" : "#ffb4a2";
      ctx.lineWidth = (selected ? 1.8 : 1.3) / this.scale;
      ctx.stroke();
    }
    ctx.restore();

    this.drawPick();
  }

  private drawPick(): void {
    const ctx = this.pickCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.scale, this.scale);
    const path = geoPath(this.projection, ctx);
    this.features.forEach((item, index) => {
      const code = index + 1;
      const r = code & 255;
      const g = (code >> 8) & 255;
      const b = (code >> 16) & 255;
      ctx.beginPath();
      path(item.feature);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fill();
    });
    ctx.restore();
  }
}

/**
 * No world-atlas 10m, três anéis degenerados das Maldivas têm área esférica
 * igual à do globo. Preenchê-los pinta o mapa inteiro de uma cor só.
 */
function cleanFeature(feature: Feature<Geometry>): Feature<Geometry> {
  const geometry = feature.geometry;
  if (geometry.type === "Polygon") {
    return ringIsDrawable(geometry.coordinates[0] as number[][]) ? feature : feature;
  }
  if (geometry.type !== "MultiPolygon") return feature;
  const coordinates = geometry.coordinates.filter((polygon) => {
    const ring = polygon[0] as number[][];
    if (!ringIsDrawable(ring)) return false;
    const area = geoArea({ type: "Polygon", coordinates: polygon });
    return area <= Math.PI;
  });
  if (!coordinates.length || coordinates.length === geometry.coordinates.length) return feature;
  return { ...feature, geometry: { ...geometry, coordinates } };
}

function ringIsDrawable(ring: number[][] | undefined): boolean {
  return Array.isArray(ring) && ring.length >= 4;
}

function touchDistance(event: TouchEvent): number {
  const a = event.touches[0];
  const b = event.touches[1];
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

export function ownerColor(owner: string, playerId: string | null): string {
  if (playerId && owner === playerId) return "#1f8a5b";
  let hash = 0;
  for (let i = 0; i < owner.length; i += 1) hash = (hash * 33 + owner.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  const sat = 28 + (hash % 18);
  const light = 38 + (hash % 10);
  return `hsl(${hue} ${sat}% ${light}%)`;
}
