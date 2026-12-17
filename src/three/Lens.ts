import {
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from 'three'

/**
 * La lente de la entrada. La escena se pinta en una textura con mipmaps y un solo
 * pase hace el enfoque (desenfoque leyendo mips más bajos), una franja de
 * desenfoque tipo tilt-shift, un brillo suave en las luces altas y el mapeo de tonos.
 *
 * El lienzo es transparente sobre la página: el color se des-premultiplica antes
 * del mapeo de tonos y se vuelve a premultiplicar después, para que los bordes y
 * la sombra se mezclen con el fondo igual que al pintar directamente.
 * Con todo a cero, el resultado coincide con el render directo.
 */
const fragmentShader = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 texel;
  uniform float focusY;
  uniform float band;
  uniform float pull;
  uniform float tilt;
  uniform float glow;
  varying vec2 vUv;

  // Ruido de gradiente entrelazado: rota las muestras y quita bandas en el verde casi negro.
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  void main() {
    float lod = max(pull, tilt * smoothstep(0.0, 0.3, abs(vUv.y - focusY) - band));
    vec4 color = textureLod(tScene, vUv, lod);
    if (lod > 0.05) {
      float a = ign(gl_FragCoord.xy) * 6.2831853;
      vec2 r = exp2(lod) * 0.9 * texel;
      color *= 0.36;
      for (int i = 0; i < 4; i++) {
        float t = a + float(i) * 1.5707963;
        color += 0.16 * textureLod(tScene, vUv + vec2(cos(t), sin(t)) * r, lod);
      }
    }
    if (glow > 0.0) {
      vec3 m = 0.5 * (textureLod(tScene, vUv, 3.5).rgb + textureLod(tScene, vUv, 5.0).rgb);
      vec3 g = max(m - 0.82, 0.0) * glow;
      color += vec4(g, max(g.r, max(g.g, g.b)));
    }
    // La luz que suma el charco de la lámpara no tiene cobertura (alfa 0): se le da la mínima que necesita
    // para no perderse al des-premultiplicar.
    float alpha = clamp(max(color.a, max(color.r, max(color.g, color.b))), 0.0, 1.0);
    vec3 rgb = color.rgb / max(alpha, 1e-4);
    #ifdef TONE_MAPPING
    rgb = toneMapping(rgb);
    #endif
    rgb = linearToOutputTexel(vec4(rgb, 1.0)).rgb + (ign(gl_FragCoord.xy + 31.0) - 0.5) / 255.0;
    // El alfa también se tramea: el charco de luz es un degradado muy suave y en 8 bits haría anillos.
    alpha = clamp(alpha + (ign(gl_FragCoord.yx + 17.0) - 0.5) / 255.0 * step(0.002, alpha), 0.0, 1.0);
    gl_FragColor = vec4(clamp(rgb, 0.0, 1.0) * alpha, alpha);
  }
`

export class Lens {
  private target: WebGLRenderTarget
  private quad: Mesh<PlaneGeometry, ShaderMaterial>
  private scene = new Scene()
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  readonly uniforms = {
    tScene: { value: null as unknown },
    texel: { value: new Vector2(1, 1) },
    focusY: { value: 0.5 },
    band: { value: 0.16 },
    pull: { value: 0 },
    tilt: { value: 0 },
    glow: { value: 0 },
  }

  constructor(renderer: WebGLRenderer) {
    const float = renderer.extensions.has('EXT_color_buffer_float')
    this.target = new WebGLRenderTarget(1, 1, {
      type: float ? HalfFloatType : UnsignedByteType,
      // El lienzo no tiene antialiasing propio: el suavizado vive aquí, con o sin coma flotante.
      samples: 4,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      stencilBuffer: false,
    })
    this.uniforms.tScene.value = this.target.texture
    const material = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    })
    this.quad = new Mesh(new PlaneGeometry(2, 2), material)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  /** Tamaño en píxeles reales del lienzo. */
  setSize(width: number, height: number) {
    this.target.setSize(width, height)
    this.uniforms.texel.value.set(1 / width, 1 / height)
  }

  /** Mientras se compilan los materiales, el destino tiene que estar puesto: si no, se compila otra variante. */
  bind(renderer: WebGLRenderer, on: boolean) {
    renderer.setRenderTarget(on ? this.target : null)
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.target.dispose()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
  }
}
