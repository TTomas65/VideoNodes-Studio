import { useMemo } from 'react';
import { text3DComposition } from './project';
import { text3DDuration } from './text3d-motion';
import { makeTimeline } from './timeline';
import TimelinePreviewDialog from './timeline-preview-dialog';

export default function Text3DPreview({ id, data, settings, background, onClose }) {
  const timeline = useMemo(() => makeTimeline([{ composition: text3DComposition({ id, data }), background }], settings), [id, data, background, settings]);
  return <TimelinePreviewDialog title="3D szöveg előnézete" positionLabel="Felirat-előnézet pozíciója"
    timeline={timeline} settings={settings} duration={text3DDuration(data)} onClose={onClose} />;
}
