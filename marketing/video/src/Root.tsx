import { Composition } from "remotion";
import { Ad } from "./Video";
import { FPS, TOTAL } from "./theme";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="HorizontalAd"
        component={Ad}
        durationInFrames={TOTAL}
        fps={FPS}
        width={1920}
        height={1080}
        defaultProps={{ format: "h" as const }}
      />
      <Composition
        id="VerticalAd"
        component={Ad}
        durationInFrames={TOTAL}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={{ format: "v" as const }}
      />
    </>
  );
};
