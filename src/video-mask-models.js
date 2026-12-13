import { SAM2_MODELS, downloadSize } from '../vendor/video-mask/sam2/constants';

export const videoMaskModels = SAM2_MODELS.filter(({ id }) => id === 'tiny' || id === 'small').map((model) => ({
  ...model,
  megabytes: Math.round(downloadSize(model) / 1e6),
}));
