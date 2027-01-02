import {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute,
  BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, ConeGeometry,
  CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, EquirectangularReflectionMapping,
  Euler, Float32BufferAttribute, Fog, Group, HemisphereLight, IcosahedronGeometry,
  InstancedBufferAttribute, InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter,
  MathUtils, Matrix3, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial,
  NearestFilter, NormalBlending, Object3D, OctahedronGeometry, PCFShadowMap, PMREMGenerator,
  PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, QuadraticBezierCurve3, Quaternion,
  RGBADepthPacking, RepeatWrapping, RingGeometry, SRGBColorSpace, Scene, ShaderMaterial,
  SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, TubeGeometry, Vector2, Vector3,
  WebGLRenderTarget, WebGLRenderer
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
globalThis.THREE = {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute,
  BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, ConeGeometry,
  CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, EquirectangularReflectionMapping,
  Euler, Float32BufferAttribute, Fog, Group, HemisphereLight, IcosahedronGeometry,
  InstancedBufferAttribute, InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter,
  MathUtils, Matrix3, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial,
  NearestFilter, NormalBlending, Object3D, OctahedronGeometry, PCFShadowMap, PMREMGenerator,
  PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, QuadraticBezierCurve3, Quaternion,
  RGBADepthPacking, RepeatWrapping, RingGeometry, SRGBColorSpace, Scene, ShaderMaterial,
  SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, TubeGeometry, Vector2, Vector3,
  WebGLRenderTarget, WebGLRenderer,
  GLTFLoader, EffectComposer, RenderPass, ShaderPass, OutputPass
};
