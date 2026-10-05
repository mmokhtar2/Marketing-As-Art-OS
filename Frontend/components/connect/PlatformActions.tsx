'use client';

import React from 'react';
import { Send, Calendar as CalendarIcon, BarChart2 } from 'lucide-react';
import { MaaButton } from '@/components/maa';
import { canPublish } from '@/lib/publishing';

/**
 * The action row under a connected platform tile on /ecosystem-connect (T07).
 *
 * Post and Schedule appear only for platforms the backend publisher supports
 * (`publishable`, from GET /api/posts/platforms). TikTok and YouTube need a
 * video upload flow that is not built, and ad-account tiles do not publish
 * posts, so they get Analyze only.
 */
export interface PlatformActionsProps {
  platformId: string;
  platformName: string;
  publishable: Set<string>;
  onPost: () => void;
  onSchedule: () => void;
  onAnalyze: () => void;
}

export default function PlatformActions({
  platformId, platformName, publishable, onPost, onSchedule, onAnalyze,
}: PlatformActionsProps) {
  const publishing = canPublish(platformId, publishable);
  return (
    <div className="flex gap-1.5">
      {publishing && (
        <>
          <MaaButton variant="ghost" size="sm" className="flex-1" onClick={onPost} aria-label={`Post to ${platformName}`}>
            <Send size={10} aria-hidden="true" /> Post
          </MaaButton>
          <MaaButton variant="ghost" size="sm" className="flex-1" onClick={onSchedule} aria-label={`Schedule a post on ${platformName}`}>
            <CalendarIcon size={10} aria-hidden="true" /> Schedule
          </MaaButton>
        </>
      )}
      <MaaButton variant="ghost" size="sm" className="flex-1" onClick={onAnalyze} aria-label={`Analyze ${platformName}`}>
        <BarChart2 size={10} aria-hidden="true" /> Analyze
      </MaaButton>
    </div>
  );
}
