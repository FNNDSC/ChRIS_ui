import {
  getState,
  type ThunkModuleToFunc,
  type UseThunk,
} from "@chhsiao1981/use-thunk";
import { NiiVue, SLICE_TYPE } from "@niivue/niivue";
import { useEffect, useRef, useState } from "react";
import { getToken } from "../../api/api.ts";
import * as DoUser from "../../reducers/user";
import FreeSurferColorLUT from "../Preview/displays/FreesurferColorLUT.v7.4.1.json";
import BlackBody from "../Preview/displays/mipav/black_body.json";
import Cardiac from "../Preview/displays/mipav/cardiac.json";
import Flow from "../Preview/displays/mipav/flow.json";
import GEColor from "../Preview/displays/mipav/ge_color.json";
import GrayRainbow from "../Preview/displays/mipav/gray_rainbow.json";
import HotGreen from "../Preview/displays/mipav/hot_green.json";
import HotIron from "../Preview/displays/mipav/hot_iron.json";
import HotMetal from "../Preview/displays/mipav/hot_metal.json";
import Hue1 from "../Preview/displays/mipav/hue1.json";
import Hue2 from "../Preview/displays/mipav/hue2.json";
import IRed from "../Preview/displays/mipav/ired.json";
import NIHMIPAV from "../Preview/displays/mipav/nih.json";
import Rainbow from "../Preview/displays/mipav/rainbow.json";
import Rainbow2 from "../Preview/displays/mipav/rainbow2.json";
import Rainbow3 from "../Preview/displays/mipav/rainbow3.json";
import Ratio from "../Preview/displays/mipav/ratio.json";
import {
  type ColorMap,
  type CrosshairLocation,
  DisplayColorMap,
  SliceType,
} from "../Preview/displays/types.ts";
import styles from "./index.module.css";

/**
 * A wrapper for `NiivueCanvas` which accepts extra props `size` and `isScaling`
 * which come together to set the value of `textHeight.
 *
 * Also, `onLocationChange` is accepted as a prop.
 *
 * ## Relative or Absolute(-ish) decoration size scaling
 *
 * See https://github.com/niivue/niivue/issues/857
 *
 * If `isScaling` is true, the vanilla behavior of NiivueCanvas is used
 * where everything (colorbars, font size, line width) scale with the
 * dimensions of the canvas. In this mode, the size of everything tends
 * to look too big on desktop screens.
 *
 * If `isScaling` is false, then `textHeight` is calculated to be some
 * value which will in effect size things absolutely, i.e. the size of
 * colorbars, text font, and line width will stay roughly the same
 * regardless of canvas dimensions.
 *
 * The final value of `textHeight` will be multiplied by `size / 10`.
 * The units of `size` are arbitrary, though it is roughly calibrated to
 * the font `pt` size where `size=10` is about the same size as text size.
 */

const SLICE_TYPE_MAP = {
  [SliceType.Axial]: SLICE_TYPE.AXIAL,
  [SliceType.Coronal]: SLICE_TYPE.CORONAL,
  [SliceType.Sagittal]: SLICE_TYPE.SAGITTAL,
  [SliceType.Multiplanar]: SLICE_TYPE.MULTIPLANAR,
};

const _COLOR_MAP: { [key: string]: ColorMap } = {
  [DisplayColorMap.Freesurfer]: FreeSurferColorLUT,
  [DisplayColorMap.BlackBody]: BlackBody,
  [DisplayColorMap.Cardiac]: Cardiac,
  [DisplayColorMap.Flow]: Flow,
  [DisplayColorMap.GEColor]: GEColor,
  [DisplayColorMap.GrayRainbow]: GrayRainbow,
  [DisplayColorMap.HotGreen]: HotGreen,
  [DisplayColorMap.HotIron]: HotIron,
  [DisplayColorMap.HotMetal]: HotMetal,
  [DisplayColorMap.Hue1]: Hue1,
  [DisplayColorMap.Hue2]: Hue2,
  [DisplayColorMap.IRed]: IRed,
  [DisplayColorMap.NIH2]: NIHMIPAV,
  [DisplayColorMap.Rainbow]: Rainbow,
  [DisplayColorMap.Rainbow2]: Rainbow2,
  [DisplayColorMap.Rainbow3]: Rainbow3,
  [DisplayColorMap.Ratio]: Ratio,
};

const fetchAuthedFile = async (url: string): Promise<File> => {
  const response = await fetch(url, {
    headers: { Authorization: `Token ${getToken()}` },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${url}`);
  }
  // NiiVue picks the reader from the file extension.
  const name = new URL(url, window.location.href).pathname.split("/").pop();
  return new File([await response.blob()], name || url);
};

type TDoUser = ThunkModuleToFunc<typeof DoUser>;

type Props = {
  size?: number;
  isScaling?: boolean;
  onLocationChange?: (location: CrosshairLocation) => void;
  urls?: string[];
  colormap: string;
  calMin: number;
  calMax: number;

  sliceType?: SliceType;

  isRadiologistView: boolean;

  isHide?: boolean;

  useUser: UseThunk<DoUser.State, TDoUser>;
};

export default (props: Props) => {
  const {
    size,
    isScaling,
    onLocationChange,
    urls,
    colormap,
    calMin,
    calMax,
    sliceType: propsSliceType,
    isRadiologistView,
    isHide,

    useUser,
  } = props;
  const sliceType = propsSliceType || SliceType.Multiplanar;

  // react useRef, useState, useSelector
  const glRef = useRef<HTMLCanvasElement>(null);
  const [theNiivue, setTheNiivue] = useState<NiiVue | null>(null);

  const [[canvasWidth, canvasHeight], setCanvasDimensions] = useState([
    400, 400,
  ]);

  // Compared by identity: reselecting a file must not revive its earlier load.
  const currentLoad = useRef({ url: "" });
  const destroyViewer = useRef<() => void>();

  const [classStateUser, _] = useUser;
  const user = getState(classStateUser) || DoUser.defaultState;
  const { isLoggedIn } = user;

  // useEffect
  useEffect(
    () => () => {
      currentLoad.current = { url: "" }; // drop in-flight loads
      destroyViewer.current?.();
    },
    [],
  );

  useEffect(() => {
    if (isHide) {
      return;
    }
    if (!glRef.current) {
      return;
    }
    if (theNiivue) {
      return;
    }

    const nv = new NiiVue({
      backgroundColor: [0, 0, 0, 1],
      isColorbarVisible: true,
      isOrientCubeVisible: false,
      crosshairWidth: 1,
      isRadiological: isRadiologistView,
      sliceType: SLICE_TYPE_MAP[sliceType],
      isSagittalNoseLeft: false,
      volumeIsNearestInterpolation: true,
    });
    const attached = nv.attachToCanvas(glRef.current);
    // Destroying mid-attach would let the attach re-register its listeners.
    destroyViewer.current = () => {
      attached.finally(() => nv.destroy());
    };
    nv.addEventListener("locationChange", ({ detail }) => {
      console.info("SizedNiivueCanvas: location:", detail);
      onLocationChange?.(detail);
    });
    for (const key in _COLOR_MAP) {
      nv.addColormap(key, _COLOR_MAP[key]);
    }
    setTheNiivue(nv);
  }, [theNiivue, glRef.current, isHide]);

  useEffect(() => {
    if (!theNiivue) {
      return;
    }
    theNiivue.sliceType = SLICE_TYPE_MAP[sliceType];
  }, [theNiivue, sliceType]);

  useEffect(() => {
    if (!theNiivue) {
      return;
    }

    theNiivue.isRadiological = isRadiologistView;
  }, [theNiivue, isRadiologistView]);

  useEffect(() => {
    if (!theNiivue) {
      return;
    }

    console.info(
      "SizedNiivueCanvas: updated colormap: volumes:",
      theNiivue.volumes.length,
    );
    if (!theNiivue.volumes.length) {
      return;
    }

    theNiivue.setVolume(0, { colormap, calMin, calMax });
  }, [theNiivue, calMin, calMax, colormap]);

  useEffect(() => {
    if (isHide) {
      return;
    }
    if (!theNiivue) {
      return;
    }

    if (!urls?.length) {
      return;
    }

    if (urls[0] === currentLoad.current.url) {
      return;
    }

    const load = { url: urls[0] };
    currentLoad.current = load;

    (async () => {
      // NiiVue keeps the old scan until the new one loads, even if that fails.
      await theNiivue.loadVolumes([]);
      // XXX TODO: multiple volumes (labelling)
      const volumes = await Promise.all(
        urls.map(async (url) => ({
          // NiiVue cannot send request headers, so fetch private files here.
          url: isLoggedIn ? await fetchAuthedFile(url) : url,
          colormap,
          calMin,
          calMax,
        })),
      );
      if (currentLoad.current !== load) {
        return;
      }
      await theNiivue.loadVolumes(volumes);
      console.info("after theNiivue.loadVolumes:", theNiivue.volumes.length);
    })();
  }, [theNiivue, urls, isLoggedIn, isHide]);

  /*
  const fullOptions = React.useMemo(() => {
    // set textHeight.
    // Internal to niivue, the font size scales with the outer canvas size.
    // To undo this effect, we need to divide by the canvas' width or height.
    // See https://github.com/niivue/niivue/issues/857
    const multiplier =
      2 / (isScaling ? Math.min(canvasWidth, canvasHeight) : 800);
    const textHeight = multiplier * (size || 10);
    return options ? { ...options, textHeight } : { textHeight };
  }, [options, size, isScaling, canvasWidth, canvasHeight]);
  */

  return (
    <div className={styles.niivueContainer}>
      <canvas ref={glRef} height={canvasWidth} width={canvasHeight} />
    </div>
  );
};
