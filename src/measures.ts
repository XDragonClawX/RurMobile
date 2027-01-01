import * as T from 'three';
import type { BuildingType } from './types';
import { cottage, type Part } from './buildings';
import { drawUpgrade, type VisualState } from './upgradeModels';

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

// Local tile coordinates, shared by the instanced landscape, thumbnails and placement mesh.
export function drawMeasure(id: string, add: Part, wet: boolean, winter = false, animated = false) {
  const wood = '#865337',
    cream = '#fff2ca',
    water = '#37a7bc';
  function tree(x: number, z: number, s = 1) {
    add('stem', wood, x, 0.19 * s, z, 0.045 * s, 0.38 * s, 0.045 * s);
    add('round', '#237657', x, 0.43 * s, z, 0.21 * s, 0.31 * s, 0.21 * s);
    add('round', winter ? '#edf7ff' : '#87b639', x - 0.03, 0.57 * s, z, 0.18 * s, 0.21 * s, 0.19 * s);
  }
  function house(x: number, z: number, color: string, yaw = 0.42, s = 1.28) {
    cottage(add, { x, z, s, yaw, wall: cream, roof: color, framed: true, dormer: true, fine: true });
  }
  /** Railing or fence along x or z. */
  function rail(x: number, z: number, length: number, along: 'x' | 'z', color = wood, height = 0.15, y = 0) {
    const n = Math.max(2, Math.round(length / 0.15));
    for (let i = 0; i <= n; i++) {
      const d = (i / n - 0.5) * length;
      add(
        'box',
        color,
        x + (along === 'x' ? d : 0),
        y + height / 2,
        z + (along === 'z' ? d : 0),
        0.018,
        height,
        0.018,
      );
    }
    for (const k of [0.55, 0.95])
      add(
        'box',
        color,
        x,
        y + height * k,
        z,
        along === 'x' ? length : 0.012,
        0.014,
        along === 'z' ? length : 0.012,
      );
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
      if (animated) add('disk', '#e1c98f', 0, 0.025, 0, 0.7, 0.06, 0.62);
      else pond(0.62);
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
      // Backed-up retention pond behind a timber dam ridge.
      add('disk', water, -0.1, 0.018, -0.14, 0.56, 0.036, 0.46);
      for (let i = 0; i < 6; i++)
        add(
          'stem',
          i % 2 ? '#8d623c' : wood,
          -0.32 + i * 0.125,
          0.06,
          0.22 - Math.abs(i - 2.5) * 0.03,
          0.042,
          0.24,
          0.042,
          0.3,
          Math.PI / 2,
          0.14 * (i - 2.5),
        );
      add('round', '#795135', 0.08, 0.086, -0.02, 0.42, 0.24, 0.39);
      for (let i = 0; i < 15; i++)
        add(
          'stem',
          i % 2 ? '#b57c42' : wood,
          0.08 + 0.24 * Math.sin(i * 2.4),
          0.18,
          -0.02 + 0.24 * Math.cos(i * 2.4),
          0.04,
          0.59,
          0.045,
          i * 2.4,
          0,
          -0.8,
        );
      reeds(0.46, -0.2);
      reeds(-0.42, -0.26);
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
        if (id === 'lachs_zucht') {
          if (!animated)
            for (let i = -1; i <= 1; i++) add('rock', '#ff8253', x + i * 0.09, 0.28, z, 0.027, 0.02, 0.105, i);
        } else if (!animated) {
          // Scraper bridge with railing and drive.
          add('box', '#605e58', x, 0.285, z, 0.56, 0.022, 0.07, x * 3);
          for (const side of [-1, 1])
            add(
              'box',
              '#b1b8bb',
              x + side * 0.03 * Math.sin(x * 3),
              0.325,
              z + side * 0.03 * Math.cos(x * 3),
              0.56,
              0.01,
              0.008,
              x * 3,
            );
          add('box', '#b1b8bb', x, 0.315, z, 0.07, 0.06, 0.06, x * 3);
        }
        for (let k = 0; k < 16; k++)
          add(
            'box',
            '#bec0ba',
            x + 0.262 * Math.sin(k * 0.3927),
            0.262,
            z + 0.262 * Math.cos(k * 0.3927),
            0.108,
            0.03,
            0.05,
            k * 0.3927,
          );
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
        if (!animated) add('round', '#008bd1', 0.14, 0.72, 0, 0.094, 0.12, 0.1);
        reeds(-0.45, 0.14);
      } else
        for (let i = -3; i <= 3; i++)
          add('round', i % 2 ? '#f78355' : '#fce06a', i * 0.17, 0.09, 0.35, 0.1, 0.09, 0.1);
      break;
    case 'kanuverleih':
    case 'wasserkraft':
      add('box', '#ac7951', -0.18, 0.05, 0, 0.9, 0.09, 0.74);
      house(-0.22, -0.1, '#c75333');
      for (let i = 0; i < 7; i++) add('box', wood, -0.6 + i * 0.14, 0.098, 0, 0.008, 0.006, 0.74);
      if (id === 'wasserkraft') {
        // Undershot wheel: hub, spokes, two rims and paddles.
        const [wx, wy, wz] = [0.4, 0.3, 0.1];
        add('disk', '#605e58', wx, wy, wz, 0.035, 0.32, 0.035, 0, Math.PI / 2);
        if (!animated) {
          for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6;
            for (const side of [-0.085, 0.085]) {
              if (i < 6) add('box', wood, wx + side, wy, wz, 0.02, 0.56, 0.026, 0, 0, a);
              add(
                'box',
                '#b57c42',
                wx + side,
                wy + 0.27 * Math.cos(a),
                wz + 0.27 * Math.sin(a),
                0.022,
                0.03,
                0.146,
                0,
                0,
                a,
              );
            }
            add(
              'box',
              wood,
              wx,
              wy + 0.285 * Math.cos(a),
              wz + 0.285 * Math.sin(a),
              0.19,
              0.085,
              0.014,
              0,
              0,
              a,
            );
          }
        }
        for (const side of [-1, 1]) add('box', '#beb39c', wx + side * 0.14, 0.17, wz, 0.045, 0.32, 0.11);
      } else
        ['#df4d25', '#ffbf21', '#175c99'].forEach((c, i) => {
          if (animated && i === 2) return;
          const z = i * 0.21 + 0.05;
          add('round', c, 0.33, 0.085, z, 0.4, 0.075, 0.085, 0.25);
          add('round', '#43372f', 0.33, 0.128, z, 0.25, 0.036, 0.052, 0.25);
          for (const k of [-0.1, 0.1])
            add('box', cream, 0.33 + k, 0.142, z - k * 0.25, 0.02, 0.012, 0.13, 0.25);
        });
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
      for (let i = -1; i <= 1; i++) {
        const z = (i % 2 ? 0 : 0.36) + 0.196;
        add('box', cream, i * 0.39, 0.1, z - 0.012, 0.16, 0.16, 0.008, 0, Math.PI / 4);
        add('box', '#43372f', i * 0.39, 0.08, z - 0.006, 0.05, 0.16, 0.008);
        add('stem', wood, i * 0.39, 0.16, z, 0.012, 0.32, 0.012);
      }
      for (const a of [0, 1.05, 2.1]) add('stem', wood, 0.02, 0.04, 0.02, 0.022, 0.2, 0.022, a, Math.PI / 2);
      for (let i = 0; i < 7; i++)
        add(
          'rock',
          '#b1a28e',
          0.02 + 0.1 * Math.sin(i * 0.9),
          0.03,
          0.02 + 0.1 * Math.cos(i * 0.9),
          0.03,
          0.025,
          0.03,
          i,
        );
      break;
    case 'rurtalbahn_halt':
      for (let i = -5; i <= 5; i++) add('box', wood, i * 0.14, 0.018, 0.23, 0.06, 0.03, 0.36);
      for (const z of [0.13, 0.33]) add('box', '#656260', 0, 0.045, z, 1.5, 0.03, 0.022);
      // Railcar with bogies, window band, doors and roof gear.
      if (!animated) {
        for (const x of [-0.28, 0.38])
          for (const k of [-0.07, 0.07])
            add('disk', '#43372f', x + k, 0.085, 0.23, 0.036, 0.27, 0.036, 0, 0, Math.PI / 2);
        add('box', '#43372f', 0.05, 0.1, 0.23, 0.9, 0.04, 0.26);
        add('box', '#ce4030', 0.05, 0.165, 0.23, 1.01, 0.1, 0.33);
        add('box', cream, 0.05, 0.275, 0.23, 0.99, 0.13, 0.32);
        add('box', '#314e5b', 0.05, 0.28, 0.23, 0.96, 0.085, 0.332);
        for (const i of [-3, -1, 1, 3]) add('box', cream, i * 0.12 + 0.05, 0.28, 0.23, 0.022, 0.09, 0.336);
        for (const x of [-0.17, 0.27]) {
          add('box', '#ce4030', x, 0.215, 0.23, 0.12, 0.2, 0.34);
          add('box', '#314e5b', x, 0.265, 0.23, 0.085, 0.09, 0.346);
        }
        for (const side of [-1, 1]) {
          add('box', '#314e5b', 0.05 + side * 0.499, 0.285, 0.23, 0.012, 0.1, 0.25);
          for (const z of [0.13, 0.33])
            add('rock', '#fce06a', 0.05 + side * 0.507, 0.18, z, 0.012, 0.014, 0.018);
        }
        add('box', '#b1b8bb', 0.05, 0.35, 0.23, 0.97, 0.028, 0.29);
        add('box', '#605e58', 0.05, 0.38, 0.23, 0.34, 0.036, 0.16);
      }
      // Platform with shelter, bench and sign.
      add('box', '#bec0ba', 0, 0.05, -0.23, 1.26, 0.1, 0.38);
      add('box', cream, 0, 0.103, -0.06, 1.26, 0.006, 0.025);
      for (const x of [-0.36, 0.36]) add('stem', wood, x, 0.28, -0.3, 0.03, 0.38, 0.03);
      add('box', '#314e5b', 0, 0.28, -0.36, 0.74, 0.26, 0.014);
      for (const x of [-0.24, 0, 0.24]) add('box', '#b1b8bb', x, 0.28, -0.35, 0.012, 0.27, 0.016);
      add('box', wood, 0, 0.175, -0.29, 0.5, 0.018, 0.08);
      add('box', '#387373', 0, 0.48, -0.25, 0.95, 0.035, 0.34, 0, 0, 0.16);
      add('stem', '#b1b8bb', 0.54, 0.28, -0.28, 0.014, 0.36, 0.014);
      add('box', '#175c99', 0.54, 0.44, -0.27, 0.15, 0.09, 0.014);
      break;
    case 'solarpark':
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          add('box', '#b1b8bb', i * 0.42, 0.09, j * 0.39, 0.04, 0.18, 0.04);
          add('box', cream, i * 0.42, 0.19, j * 0.39, 0.39, 0.045, 0.34, 0, 0, 0.56);
          add('box', '#204d83', i * 0.42, 0.21, j * 0.39 + 0.014, 0.36, 0.045, 0.31, 0, 0, 0.56);
          // Cell grid on the tilted panel.
          const [rise, run] = [Math.cos(0.56), Math.sin(0.56)];
          const [y, z] = [0.21 + 0.0235 * rise, j * 0.39 + 0.014 + 0.0235 * run];
          for (const k of [-0.06, 0.06])
            add('box', '#b1b8bb', i * 0.42 + k, y, z, 0.006, 0.004, 0.31, 0, 0, 0.56);
          add('box', '#b1b8bb', i * 0.42, y, z, 0.36, 0.004, 0.006, 0, 0, 0.56);
        }
      break;
    case 'windkraft':
      add('disk', '#bec0ba', 0, 0.02, 0, 0.17, 0.05, 0.17);
      add('stem', cream, 0, 0.52, 0, 0.062, 1.04, 0.062);
      add('box', '#314e5b', 0, 0.09, 0.058, 0.035, 0.08, 0.012);
      add('box', '#d74e27', 0, 0.77, 0, 0.092, 0.03, 0.092, 0.4);
      add('box', cream, 0, 1.01, -0.02, 0.1, 0.1, 0.24);
      add('box', '#b1b8bb', 0, 1.07, -0.09, 0.05, 0.03, 0.06);
      if (!animated) {
        for (let i = 0; i < 3; i++) {
          const a = i * 2.094 + 0.3;
          // Blades taper towards the tip.
          add('stem', '#fff', -0.28 * Math.sin(a), 1 + 0.28 * Math.cos(a), 0.12, 0.042, 0.54, 0.014, 0, a);
          add('box', '#d74e27', -0.5 * Math.sin(a), 1 + 0.5 * Math.cos(a), 0.12, 0.064, 0.05, 0.026, 0, a);
        }
        add('round', '#d74e27', 0, 1, 0.12, 0.086, 0.086, 0.086);
      }
      break;
    case 'intensiv_farm':
      for (let i = -4; i <= 4; i++)
        add('box', i % 2 ? '#cd8c30' : '#f8cb53', i * 0.155, 0.05, 0, 0.15, 0.11, 1.42 - Math.abs(i) * 0.13);
      house(0.2, -0.2, '#9b3b22');
      add('disk', '#b1b8bb', 0.56, 0.25, -0.12, 0.09, 0.5, 0.09);
      add('round', '#bec0ba', 0.56, 0.5, -0.12, 0.092, 0.06, 0.092);
      for (const y of [0.15, 0.3, 0.44]) add('disk', '#605e58', 0.56, y, -0.12, 0.094, 0.012, 0.094);
      for (const [x, y] of [
        [-0.2, 0.17],
        [-0.05, 0.17],
        [-0.125, 0.29],
      ])
        add('disk', '#daa95c', x, y, 0.4, 0.07, 0.13, 0.07, 0, 0, Math.PI / 2);
      break;
    case 'extensive_weide':
      tree(-0.43, -0.25);
      if (!animated)
        for (let i = -1; i <= 1; i++) {
          add('box', i ? cream : wood, i * 0.35, 0.17, i ? 0.14 : -0.27, 0.31, 0.2, 0.17);
          add('box', '#43372f', i * 0.35 + 0.15, 0.23, i ? 0.21 : -0.2, 0.12, 0.13, 0.12);
        }
      rail(0, 0.46, 1.1, 'x', wood, 0.24);
      break;
    case 'natura_zentrum':
    case 'oeko_tourismus':
    case 'besucherzentrum':
      house(
        -0.13,
        0.06,
        id === 'natura_zentrum' ? '#267853' : id === 'oeko_tourismus' ? '#dc8b24' : '#c35138',
      );
      if (id === 'besucherzentrum') house(0.4, -0.22, '#485d61', -0.3, 1);
      // Terrace with railing, and a flag or information board by the path.
      add('box', '#ac7951', -0.06, 0.03, 0.47, 0.62, 0.04, 0.24);
      for (let i = -3; i <= 3; i++) add('box', wood, -0.06 + i * 0.085, 0.052, 0.47, 0.008, 0.006, 0.24);
      rail(-0.06, 0.585, 0.62, 'x', wood, 0.12, 0.05);
      add('stem', '#b1b8bb', 0.46, 0.38, 0.36, 0.014, 0.76, 0.014);
      if (!animated)
        add(
          'box',
          id === 'oeko_tourismus' ? '#dc8b24' : id === 'natura_zentrum' ? '#267853' : '#175c99',
          0.55,
          0.66,
          0.36,
          0.17,
          0.12,
          0.01,
          0.2,
        );
      if (id === 'besucherzentrum') add('box', '#beb39c', 0.42, 0.012, 0.18, 0.14, 0.02, 0.5, 0.3);
      else tree(0.4, -0.24, id === 'natura_zentrum' ? 1.3 : 0.85);
      tree(-0.46, -0.27, 0.8);
      break;
  }
}

// Bake vertex colours into one draw call; no texture loads or per-part materials.
export function measureMesh(id: string, wet: boolean, thumbnail = false, state: VisualState = {}, upgradeOnly = false) {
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
  if (thumbnail && !upgradeOnly) {
    add('hex', wet ? '#196080' : '#98693c', 0, -0.14, 0, 1, 0.21, 1);
    add('hex', wet ? '#3db5ce' : '#a4c85a', 0, -0.04, 0, 1, 0.08, 1);
  }
  if (!upgradeOnly) drawMeasure(id, add, wet);
  drawUpgrade(id, add, state);
  Object.values(shapes).forEach((shape) => shape.dispose());
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    transparent: !thumbnail && !upgradeOnly,
    opacity: thumbnail || upgradeOnly ? 1 : 0.86,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.renderOrder = 10;
  return mesh;
}

let previews: Record<string, string> | undefined;
export function thumbnails(catalog: BuildingType[], state: VisualState = {}) {
  const defaultState = !state.level && !state.paused && !state.wear;
  if (defaultState && previews) return previews;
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
      const mesh = measureMesh(b.id, b.allowedTerrain?.[0] === 'Water', true, state);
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
    if (defaultState) previews = images;
    return images;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
