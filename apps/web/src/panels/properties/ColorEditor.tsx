import { useLingui } from '@lingui/react/macro';
import { useEffect, useState } from 'react';
import {
  type Color,
  ColorArea,
  ColorSlider,
  ColorThumb,
  parseColor as parseAriaColor,
  SliderTrack,
} from 'react-aria-components';
import { NumberField } from './NumberField';
import { fromOklch, parseColor, type RGBA, toHex, toOklch } from './values';

/** Color de React Aria a partir de uno del modelo. */
function toAria(color: RGBA): Color {
  const channel = (value: number) => Math.round(value * 255);
  return parseAriaColor(
    `rgba(${channel(color.r)}, ${channel(color.g)}, ${channel(color.b)}, ${color.a})`,
  ).toFormat('hsb');
}

function fromAria(color: Color): RGBA {
  const rgb = color.toFormat('rgb');
  return {
    r: rgb.getChannelValue('red') / 255,
    g: rgb.getChannelValue('green') / 255,
    b: rgb.getChannelValue('blue') / 255,
    a: rgb.getChannelValue('alpha'),
  };
}

/**
 * Editor de un color: área de saturación y brillo, matiz y opacidad (React Aria, accesibles
 * con teclado), y campos HEX y OKLCH (con `culori`). Todo color queda en la gama sRGB.
 */
export function ColorEditor({ value, onChange }: { value: RGBA; onChange: (value: RGBA) => void }) {
  const { t } = useLingui();
  // El área trabaja en HSB: se guarda su estado para no perder el matiz en grises.
  const [aria, setAria] = useState(() => toAria(value));
  const [hex, setHex] = useState(() => toHex(value));
  useEffect(() => {
    if (toHex(fromAria(aria)) !== toHex(value) || fromAria(aria).a !== value.a)
      setAria(toAria(value));
    setHex(toHex(value));
  }, [value, aria]);

  const applyAria = (next: Color) => {
    setAria(next);
    onChange(fromAria(next));
  };
  const oklch = toOklch(value);
  const setOklch = (part: Partial<typeof oklch>) =>
    onChange(fromOklch({ ...oklch, ...part }, value.a));

  return (
    <div className="color-editor">
      <ColorArea
        className="color-editor__area"
        aria-label={t`Saturación y brillo`}
        value={aria}
        onChange={applyAria}
        xChannel="saturation"
        yChannel="brightness"
      >
        <ColorThumb className="color-editor__thumb" />
      </ColorArea>
      <ColorSlider
        className="color-editor__slider"
        aria-label={t`Matiz`}
        value={aria}
        onChange={applyAria}
        channel="hue"
      >
        <SliderTrack className="color-editor__track">
          <ColorThumb className="color-editor__thumb" />
        </SliderTrack>
      </ColorSlider>
      <ColorSlider
        className="color-editor__slider"
        aria-label={t`Opacidad del color`}
        value={aria}
        onChange={applyAria}
        channel="alpha"
      >
        <SliderTrack className="color-editor__track color-editor__track--alpha">
          <ColorThumb className="color-editor__thumb" />
        </SliderTrack>
      </ColorSlider>

      <div className="color-editor__row">
        <input
          className="color-editor__hex"
          aria-label={t`Color en hexadecimal`}
          value={hex}
          onChange={(event) => setHex(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            const parsed = parseColor(hex, value.a);
            if (parsed) onChange(parsed);
            else setHex(toHex(value));
          }}
          onBlur={() => {
            const parsed = parseColor(hex, value.a);
            if (parsed && toHex(parsed) !== toHex(value)) onChange(parsed);
            else setHex(toHex(value));
          }}
        />
        <NumberField
          label={t`Opacidad del color`}
          prefix="%"
          value={Math.round(value.a * 100)}
          mixedLabel=""
          minValue={0}
          maxValue={100}
          onChange={(next) => onChange({ ...value, a: next / 100 })}
        />
      </div>
      <div className="color-editor__row color-editor__row--oklch">
        <NumberField
          label={t`Luminosidad OKLCH`}
          prefix="L"
          value={Math.round(oklch.l * 1000) / 10}
          mixedLabel=""
          minValue={0}
          maxValue={100}
          step={0.1}
          onChange={(next) => setOklch({ l: next / 100 })}
        />
        <NumberField
          label={t`Croma OKLCH`}
          prefix="C"
          value={Math.round(oklch.c * 1000) / 1000}
          mixedLabel=""
          minValue={0}
          maxValue={0.4}
          step={0.001}
          formatOptions={{ maximumFractionDigits: 3 }}
          onChange={(next) => setOklch({ c: next })}
        />
        <NumberField
          label={t`Tono OKLCH`}
          prefix="H"
          value={Math.round(oklch.h)}
          mixedLabel=""
          minValue={0}
          maxValue={360}
          onChange={(next) => setOklch({ h: next })}
        />
      </div>
    </div>
  );
}
