/**
 * Fuentes incluidas en el editor: las mismas de la interfaz (Manrope, Montserrat y JetBrains
 * Mono, OFL-1.1, de Fontsource). Ya están en el build, así que usarlas no suma peso: solo se
 * descargan las partes del alfabeto que hacen falta. Archivo generado a partir de los
 * `unicode.json` de cada paquete.
 */

import f24 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-cyrillic-ext-wght-italic.woff2?url';
import f18 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-cyrillic-ext-wght-normal.woff2?url';
import f25 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-cyrillic-wght-italic.woff2?url';
import f19 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-cyrillic-wght-normal.woff2?url';
import f26 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-greek-wght-italic.woff2?url';
import f20 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-greek-wght-normal.woff2?url';
import f23 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-ext-wght-italic.woff2?url';
import f17 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-ext-wght-normal.woff2?url';
import f22 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-italic.woff2?url';
import f16 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';
import f27 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-vietnamese-wght-italic.woff2?url';
import f21 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-vietnamese-wght-normal.woff2?url';
import f2 from '@fontsource-variable/manrope/files/manrope-cyrillic-ext-wght-normal.woff2?url';
import f3 from '@fontsource-variable/manrope/files/manrope-cyrillic-wght-normal.woff2?url';
import f4 from '@fontsource-variable/manrope/files/manrope-greek-wght-normal.woff2?url';
import f1 from '@fontsource-variable/manrope/files/manrope-latin-ext-wght-normal.woff2?url';
import f0 from '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url';
import f5 from '@fontsource-variable/manrope/files/manrope-vietnamese-wght-normal.woff2?url';
import f13 from '@fontsource-variable/montserrat/files/montserrat-cyrillic-ext-wght-italic.woff2?url';
import f8 from '@fontsource-variable/montserrat/files/montserrat-cyrillic-ext-wght-normal.woff2?url';
import f14 from '@fontsource-variable/montserrat/files/montserrat-cyrillic-wght-italic.woff2?url';
import f9 from '@fontsource-variable/montserrat/files/montserrat-cyrillic-wght-normal.woff2?url';
import f12 from '@fontsource-variable/montserrat/files/montserrat-latin-ext-wght-italic.woff2?url';
import f7 from '@fontsource-variable/montserrat/files/montserrat-latin-ext-wght-normal.woff2?url';
import f11 from '@fontsource-variable/montserrat/files/montserrat-latin-wght-italic.woff2?url';
import f6 from '@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2?url';
import f15 from '@fontsource-variable/montserrat/files/montserrat-vietnamese-wght-italic.woff2?url';
import f10 from '@fontsource-variable/montserrat/files/montserrat-vietnamese-wght-normal.woff2?url';
import type { FaceSource } from './sources';

export const BUNDLED_FACES: readonly FaceSource[] = [
  {
    family: 'Manrope',
    italic: false,
    weight: [200, 800],
    variable: true,
    parts: [
      {
        url: f0,
        ranges:
          'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
      },
      {
        url: f1,
        ranges:
          'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
      },
      { url: f2, ranges: 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F' },
      { url: f3, ranges: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
      { url: f4, ranges: 'U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF' },
      {
        url: f5,
        ranges:
          'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
      },
    ],
  },
  {
    family: 'Montserrat',
    italic: false,
    weight: [100, 900],
    variable: true,
    parts: [
      {
        url: f6,
        ranges:
          'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
      },
      {
        url: f7,
        ranges:
          'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
      },
      { url: f8, ranges: 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F' },
      { url: f9, ranges: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
      {
        url: f10,
        ranges:
          'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
      },
    ],
  },
  {
    family: 'Montserrat',
    italic: true,
    weight: [100, 900],
    variable: true,
    parts: [
      {
        url: f11,
        ranges:
          'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
      },
      {
        url: f12,
        ranges:
          'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
      },
      { url: f13, ranges: 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F' },
      { url: f14, ranges: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
      {
        url: f15,
        ranges:
          'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
      },
    ],
  },
  {
    family: 'JetBrains Mono',
    italic: false,
    weight: [100, 800],
    variable: true,
    parts: [
      {
        url: f16,
        ranges:
          'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
      },
      {
        url: f17,
        ranges:
          'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
      },
      { url: f18, ranges: 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F' },
      { url: f19, ranges: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
      { url: f20, ranges: 'U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF' },
      {
        url: f21,
        ranges:
          'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
      },
    ],
  },
  {
    family: 'JetBrains Mono',
    italic: true,
    weight: [100, 800],
    variable: true,
    parts: [
      {
        url: f22,
        ranges:
          'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
      },
      {
        url: f23,
        ranges:
          'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
      },
      { url: f24, ranges: 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F' },
      { url: f25, ranges: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
      { url: f26, ranges: 'U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF' },
      {
        url: f27,
        ranges:
          'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
      },
    ],
  },
];
