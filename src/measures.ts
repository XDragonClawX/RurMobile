import * as T from 'three';
import type { BuildingType } from './types';

export function measureShapes(smooth = false) {
  return {
    hex: new T.CylinderGeometry(1, 1, 1, 6),
    box: new T.BoxGeometry(),
    round: smooth ? new T.SphereGeometry(1, 12, 8) : new T.DodecahedronGeometry(1),
    rock: new T.IcosahedronGeometry(1),
    stem: new T.CylinderGeometry(0.65, 1, 1, 8),
    disk: new T.CylinderGeometry(1, 1, 1, 16),
    fir: new T.CylinderGeometry(0.16, 1, 1, 8),
  };
}
type Part = (
  shape: keyof ReturnType<typeof measureShapes>,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw?: number,
  roll?: number,
  pitch?: number,
) => void;

// Local tile coordinates, shared by the instanced landscape, thumbnails and placement mesh.
export function drawMeasure(id: string, add: Part, wet: boolean, winter = false) {
  const wood = '#865337',
    cream = '#fff2ca',
    water = '#37a7bc';
  function tree(x: number, z: number, s = 1) {
    add('stem', wood, x, 0.19 * s, z, 0.045 * s, 0.38 * s, 0.045 * s);
    add('round', '#237657', x, 0.43 * s, z, 0.21 * s, 0.31 * s, 0.21 * s);
    add('round', winter ? '#edf7ff' : '#87b639', x - 0.03, 0.57 * s, z, 0.18 * s, 0.21 * s, 0.19 * s);
  }
  function house(x: number, z: number, color: string) {
    add('box', cream, x, 0.24, z, 0.54, 0.39, 0.45);
    for (const side of [-1, 1]) {
      add('box', color, x, 0.51, z + side * 0.13, 0.64, 0.055, 0.34, 0, 0, side * 0.56);
      add('box', '#325967', x + side * 0.17, 0.27, z + 0.228, 0.09, 0.12, 0.02);
    }
    add('box', wood, x, 0.16, z + 0.23, 0.11, 0.25, 0.02);
    add('box', '#95694b', x - 0.17, 0.56, z - 0.08, 0.075, 0.27, 0.09);
  }
  function reeds(x: number, z: number) {
    for (let i = -2; i <= 2; i++)
      add(
        'fir',
        i % 2 ? '#497c40' : '#9ab83d',
        x + i * 0.065,
        0.15,
        z + 0.035 * (i % 2),
        0.049,
        0.3 + 0.09 * (i % 2),
        0.048,
        0,
        -i * 0.18,
      );
  }
  function pond(r: number) {
    add('disk', '#e1c98f', 0, 0.025, 0, r + 0.08, 0.06, r);
    add('disk', water, 0, 0.06, 0, r, 0.032, r - 0.08);
  }
  switch (id) {
    case 'auenwald':
      for (let i = 0; i < 8; i++)
        tree(0.52 * Math.sin(i * 2.4), 0.52 * Math.cos(i * 2.4), 0.69 + (i % 3) * 0.22);
      tree(0, 0, 1.4);
      break;
    case 'altarm':
      if (!wet) pond(0.67);
      add('round', '#93af4a', -0.18, 0.065, -0.14, 0.42, 0.13, 0.33);
      tree(-0.27, -0.23, 0.9);
      reeds(0.15, -0.1);
      reeds(0.48, 0.22);
      break;
    case 'totholz':
      for (const i of [-1, 1]) {
        add('stem', wood, 0, 0.14, i * 0.17, 0.12, 1.15, 0.12, i * 0.45, Math.PI / 2);
        add('stem', '#b98751', i * 0.25, 0.23, 0.04, 0.055, 0.42, 0.055, 0, i * 0.8);
      }
      reeds(-0.4, -0.33);
      break;
    case 'kiesbett':
    case 'ufer_entfesselung':
      add('disk', '#e6ce9f', 0, 0.034, 0, 0.65, 0.07, 0.52);
      for (let i = 0; i < 19; i++) {
        const r = Math.sqrt(i) * 0.13;
        add(
          'rock',
          ['#746f66', '#b1a28e', '#ece3c8'][i % 3],
          r * Math.sin(i * 2.4),
          0.09,
          r * Math.cos(i * 2.4),
          0.15,
          0.09,
          0.12,
          i,
        );
      }
      if (id === 'ufer_entfesselung') {
        tree(-0.45, -0.26);
        reeds(0.43, 0.2);
      }
      break;
    case 'fischpass':
    case 'sohlgleite':
      if (id === 'fischpass') {
        for (const x of [-0.47, 0.47]) add('box', '#beb39c', x, 0.13, 0, 0.14, 0.29, 1.22);
        for (let i = 0; i < 4; i++)
          add('box', '#eee1bb', i % 2 ? 0.13 : -0.13, 0.14, i * 0.32 - 0.47, 0.64, 0.23, 0.09);
      } else
        for (let i = -2; i <= 2; i++)
          for (let j = -2; j <= 2; j++)
            add(
              'rock',
              j % 2 ? '#ac9a7e' : '#dad1bc',
              i * 0.27,
              0.05,
              j * 0.27 + 0.05 * (i % 2),
              0.16,
              0.14 - j * 0.032,
              0.13,
              i + j,
            );
      break;
    case 'deichrueck':
      for (let i = -3; i <= 3; i++)
        add('rock', i % 2 ? '#85b047' : '#699544', i * 0.2, 0.04, 0.13 * Math.cos(i), 0.24, 0.32, 0.36);
      reeds(-0.25, 0.44);
      break;
    case 'polder':
    case 'regenbecken':
      pond(0.62);
      if (id === 'polder') {
        reeds(0.44, 0.33);
        tree(-0.42, -0.33, 0.75);
      } else
        for (let i = 0; i < 14; i++) {
          const a = (i * Math.PI) / 7;
          add(
            'box',
            '#bec0ba',
            0.66 * Math.cos(a),
            0.09,
            0.61 * Math.sin(a),
            0.29,
            0.21,
            0.12,
            Math.PI / 2 - a,
          );
        }
      break;
    case 'biber_station':
      add('round', '#795135', 0, 0.086, 0, 0.45, 0.25, 0.42);
      for (let i = 0; i < 15; i++)
        add(
          'stem',
          i % 2 ? '#b57c42' : wood,
          0.25 * Math.sin(i * 2.4),
          0.18,
          0.25 * Math.cos(i * 2.4),
          0.04,
          0.59,
          0.045,
          i * 2.4,
          0,
          -0.8,
        );
      reeds(0.46, -0.2);
      break;
    case 'lachs_zucht':
    case 'klaerwerk_upgrade':
      for (const [x, z] of [
        [-0.31, -0.23],
        [0.31, -0.23],
        [0, 0.32],
      ]) {
        add('disk', '#babab1', x, 0.12, z, 0.29, 0.26, 0.29);
        add('disk', water, x, 0.25, z, 0.235, 0.034, 0.235);
        if (id === 'lachs_zucht')
          for (let i = -1; i <= 1; i++) add('rock', '#ff8253', x + i * 0.09, 0.28, z, 0.027, 0.02, 0.105, i);
        else add('box', '#605e58', x, 0.29, z, 0.54, 0.05, 0.052, x * 3);
      }
      break;
    case 'eisvogel_nist':
    case 'insektenhotel':
      add('box', wood, 0, 0.28, 0, 0.62, 0.56, 0.27);
      for (let i = 0; i < 9; i++)
        add(
          'box',
          i % 2 ? '#daa95c' : '#f3d9a1',
          ((i % 3) - 1) * 0.18,
          0.11 + Math.floor(i / 3) * 0.17,
          0.14,
          0.145,
          0.13,
          0.03,
        );
      add('box', '#be593a', 0, 0.59, 0, 0.74, 0.07, 0.42, 0, 0, 0.15);
      if (id === 'eisvogel_nist') {
        add('round', '#008bd1', 0.14, 0.72, 0, 0.094, 0.12, 0.1);
        reeds(-0.45, 0.14);
      } else
        for (let i = -3; i <= 3; i++)
          add('round', i % 2 ? '#f78355' : '#fce06a', i * 0.17, 0.09, 0.35, 0.1, 0.09, 0.1);
      break;
    case 'kanuverleih':
    case 'wasserkraft':
      add('box', '#ac7951', -0.18, 0.05, 0, 0.9, 0.09, 0.74);
      house(-0.22, -0.1, '#c75333');
      if (id === 'wasserkraft')
        for (let i = 0; i < 6; i++)
          add('box', wood, 0.34, 0.29, 0.1, 0.18, 0.61, 0.056, 0, 0, (i * Math.PI) / 6);
      else
        ['#df4d25', '#ffbf21', '#175c99'].forEach((c, i) =>
          add('round', c, 0.27, 0.09, i * 0.21 + 0.05, 0.43, 0.075, 0.09, 0.25),
        );
      break;
    case 'campingplatz':
      tree(-0.48, -0.17);
      tree(0.48, -0.29, 0.8);
      for (let i = -1; i <= 1; i++)
        for (const side of [-1, 1])
          add(
            'box',
            ['#de5d2f', '#ffca45', '#297f87'][i + 1],
            i * 0.39 + side * 0.085,
            0.15,
            i % 2 ? 0 : 0.36,
            0.36,
            0.04,
            0.39,
            0,
            side * -1,
          );
      break;
    case 'rurtalbahn_halt':
      for (const z of [0.12, 0.34]) add('box', '#656260', 0, 0.045, z, 1.5, 0.07, 0.035);
      add('box', cream, 0.05, 0.23, 0.23, 1, 0.29, 0.32);
      add('box', '#ce4030', 0.05, 0.14, 0.23, 1.01, 0.12, 0.33);
      for (let i = -2; i <= 2; i++) add('box', '#314e5b', i * 0.18 + 0.05, 0.29, 0.39, 0.15, 0.105, 0.02);
      for (const x of [-0.36, 0.36]) add('stem', wood, x, 0.22, -0.23, 0.04, 0.44, 0.04);
      add('box', '#387373', 0, 0.45, -0.23, 1, 0.06, 0.36, 0, 0, 0.2);
      break;
    case 'solarpark':
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          add('box', '#b1b8bb', i * 0.42, 0.09, j * 0.39, 0.04, 0.18, 0.04);
          add('box', cream, i * 0.42, 0.19, j * 0.39, 0.39, 0.045, 0.34, 0, 0, 0.56);
          add('box', '#204d83', i * 0.42, 0.21, j * 0.39 + 0.014, 0.36, 0.045, 0.31, 0, 0, 0.56);
        }
      break;
    case 'windkraft':
      add('stem', cream, 0, 0.52, 0, 0.074, 1.04, 0.074);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 0.3;
        add('box', '#fff', -0.28 * Math.sin(a), 1 + 0.28 * Math.cos(a), 0.08, 0.078, 0.57, 0.05, 0, a);
      }
      add('round', '#d74e27', 0, 1, 0.12, 0.086, 0.086, 0.086);
      break;
    case 'intensiv_farm':
      for (let i = -4; i <= 4; i++)
        add('box', i % 2 ? '#cd8c30' : '#f8cb53', i * 0.155, 0.05, 0, 0.15, 0.11, 1.42 - Math.abs(i) * 0.13);
      house(0.21, -0.19, '#9b3b22');
      break;
    case 'extensive_weide':
      tree(-0.43, -0.25);
      for (let i = -1; i <= 1; i++) {
        add('box', i ? cream : wood, i * 0.35, 0.17, i ? 0.14 : -0.27, 0.31, 0.2, 0.17);
        add('box', '#43372f', i * 0.35 + 0.15, 0.23, i ? 0.21 : -0.2, 0.12, 0.13, 0.12);
      }
      for (let i = -2; i <= 2; i++) add('stem', wood, i * 0.25, 0.13, 0.46, 0.04, 0.26, 0.04);
      add('box', wood, 0, 0.19, 0.46, 1.1, 0.05, 0.04);
      break;
    case 'natura_zentrum':
    case 'oeko_tourismus':
    case 'besucherzentrum':
      house(
        -0.13,
        0.06,
        id === 'natura_zentrum' ? '#267853' : id === 'oeko_tourismus' ? '#dc8b24' : '#c35138',
      );
      if (id === 'besucherzentrum') house(0.35, -0.2, '#485d61');
      else tree(0.4, -0.24, id === 'natura_zentrum' ? 1.3 : 0.85);
      tree(-0.46, -0.27, 0.8);
      break;
  }
}

// Bake vertex colours into one draw call; no texture loads or per-part materials.
export function measureMesh(id: string, wet: boolean, thumbnail = false) {
  const shapes = measureShapes(),
    obj = new T.Object3D(),
    color = new T.Color();
  const positions: number[] = [],
    colors: number[] = [];
  const v = new T.Vector3();
  const add: Part = (shape, c, x, y, z, w, h, d, yaw = 0, roll = 0, pitch = 0) => {
    obj.position.set(x, y, z);
    obj.rotation.set(pitch, yaw, roll, 'YXZ');
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    color.set(c);
    const { index, attributes } = shapes[shape];
    for (let i = 0; i < (index?.count ?? attributes.position.count); i++) {
      v.fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(obj.matrix);
      positions.push(v.x, v.y, v.z);
      colors.push(color.r, color.g, color.b);
    }
  };
  if (thumbnail) {
    add('hex', wet ? '#196080' : '#98693c', 0, -0.14, 0, 1, 0.21, 1);
    add('hex', wet ? '#3db5ce' : '#a4c85a', 0, -0.04, 0, 1, 0.08, 1);
  }
  drawMeasure(id, add, wet);
  Object.values(shapes).forEach((shape) => shape.dispose());
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    transparent: !thumbnail,
    opacity: thumbnail ? 1 : 0.86,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.renderOrder = 10;
  return mesh;
}

let previews: Record<string, string> | undefined;
export function thumbnails(catalog: BuildingType[]) {
  if (previews) return previews;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return {};
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const images: Record<string, string> = {};
  try {
    renderer.setSize(216, 162, false);
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1.14, 1.14, 0.855, -0.855, 0.1, 15);
    const sun = new T.DirectionalLight('#fff2d6', 2.45);
    sun.position.set(-3, 6, 3);
    scene.add(sun, new T.HemisphereLight('#f0fcff', '#ffdbb9', 1.72));
    for (const b of catalog) {
      const mesh = measureMesh(b.id, b.allowedTerrain?.[0] === 'Water', true);
      scene.add(mesh);
      const tall = b.id === 'windkraft';
      camera.position.set(1.7, tall ? 2 : 3.3, 5);
      camera.lookAt(0, tall ? 0.5 : 0.08, 0);
      renderer.render(scene, camera);
      images[b.id] = canvas.toDataURL();
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    previews = images;
    return images;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
