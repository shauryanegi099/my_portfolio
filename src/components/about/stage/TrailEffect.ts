/**
 * TRAILS: the film's shutter.
 *
 * A feedback effect for the high tier. Each frame the picture is combined
 * with what the previous frames left behind, faded by `decay`:
 *     trail = max(frame, trail · decay)
 * `max`, not a sum: a still picture stays exactly as bright as it was, and
 * only what MOVES leaves light behind it. So a formation at rest is as crisp
 * as ever, and a formation in flight (a morph, a chapter fly-through, the
 * ignition, the track travelling) draws its own path in light.
 *
 * How long the shutter stays open is the film's decision, not React's: the
 * stage writes `stageBus.trail` (0 = closed, 1 = wide open) every frame and
 * this effect reads it in its own `update`. Nothing here is a prop.
 */
import { Effect, BlendFunction } from "postprocessing";
import {
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Uniform,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from "three";
import { stageBus } from "./stageBus";

const fragment = /* glsl */ `
uniform sampler2D trailMap;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec4 t = texture2D(trailMap, uv);
  outputColor = vec4(max(inputColor.rgb, t.rgb), inputColor.a);
}
`;

const accumulate = {
  vertex: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = position.xy * 0.5 + 0.5;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragment: /* glsl */ `
    uniform sampler2D tFrame;
    uniform sampler2D tPrev;
    uniform float decay;
    varying vec2 vUv;
    void main() {
      vec3 now = texture2D(tFrame, vUv).rgb;
      // a tail is never as bright as the thing that left it (first step down
      // by a quarter, then the decay): dense swarms streak, they do not flood
      vec3 was = min(texture2D(tPrev, vUv).rgb, vec3(0.75)) * decay;
      // kill the last grey of a fading tail so the ground returns to true black
      was *= step(0.004, max(was.r, max(was.g, was.b)));
      gl_FragColor = vec4(max(now, was), 1.0);
    }
  `,
};

const makeTarget = () => {
  const t = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, stencilBuffer: false });
  t.texture.minFilter = LinearFilter;
  t.texture.magFilter = LinearFilter;
  t.texture.generateMipmaps = false;
  return t;
};

export class TrailEffect extends Effect {
  private a = makeTarget();
  private b = makeTarget();
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;
  private readonly mesh: Mesh;
  private primed = false;

  constructor() {
    super("TrailEffect", fragment, {
      blendFunction: BlendFunction.SET,
      uniforms: new Map<string, Uniform<Texture | null>>([["trailMap", new Uniform<Texture | null>(null)]]),
    });
    this.material = new ShaderMaterial({
      vertexShader: accumulate.vertex,
      fragmentShader: accumulate.fragment,
      uniforms: { tFrame: { value: null }, tPrev: { value: null }, decay: { value: 0.5 } },
      depthTest: false,
      depthWrite: false,
    });
    // one triangle that covers the screen
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, deltaTime = 1 / 60) {
    const open = Math.min(1, Math.max(0, stageBus.trail));
    // per-frame decay at 60fps, corrected for the real frame time
    const perFrame = 0.5 + 0.4 * open;
    const u = this.material.uniforms;
    u.tFrame.value = inputBuffer.texture;
    u.tPrev.value = this.a.texture;
    u.decay.value = this.primed ? Math.pow(perFrame, Math.min(4, Math.max(0.25, deltaTime * 60))) : 0;
    this.primed = true;

    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.b);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(previous);

    const t = this.a;
    this.a = this.b;
    this.b = t;
    (this.uniforms.get("trailMap") as Uniform<Texture | null>).value = this.a.texture;
  }

  setSize(width: number, height: number) {
    this.a.setSize(width, height);
    this.b.setSize(width, height);
    this.primed = false;
  }

  dispose() {
    super.dispose();
    this.a.dispose();
    this.b.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
