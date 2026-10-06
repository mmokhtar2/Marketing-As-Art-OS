/**
 * MAA design-system components.
 *
 * Built once in Phase 1 of the UI migration from the shared-component registry
 * in SCREEN_EXTRACTION.md §02, so screens compose these rather than
 * re-embedding card/button/grid markup per screen.
 *
 * Import from '@/components/maa' rather than reaching into individual files.
 */
export { MaaButton } from './Button';
export type { MaaButtonProps, MaaLinkButtonProps } from './Button';

export { MaaField } from './Field';
export type { MaaFieldProps } from './Field';

export { MaaCard } from './Card';
export type { MaaCardProps } from './Card';

export { ScreenHeader, LiveStatusPill, LanguageToggle } from './ScreenHeader';
export type { ScreenHeaderProps, LiveStatus } from './ScreenHeader';

export { FigureNote, NotComputed } from './FigureNote';
export type { FigureNoteKind, FigureNoteProps } from './FigureNote';

export { RoadmapLabel } from './RoadmapLabel';
export type { RoadmapLabelProps } from './RoadmapLabel';

export { MetricWall, MetricCell } from './MetricWall';
export type { MetricWallProps, MetricCellData } from './MetricWall';

export { SteppedTimeline } from './SteppedTimeline';
export type { TimelineStep, StepState } from './SteppedTimeline';

export { ReasoningCardSet } from './ReasoningCardSet';
export type { ReasoningCard } from './ReasoningCardSet';

export { PipelineStrip, PIPELINE_STAGES } from './PipelineStrip';
export type { PipelineStage } from './PipelineStrip';
