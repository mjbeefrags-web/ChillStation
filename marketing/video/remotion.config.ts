import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
// Quality: high-bitrate H.264, good for a brand campaign.
Config.setCodec("h264");
Config.setConcurrency(null); // let Remotion pick based on CPU cores
