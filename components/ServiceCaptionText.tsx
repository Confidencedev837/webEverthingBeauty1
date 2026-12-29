import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

const HASHTAG_TOKEN_RE = /(#[A-Za-z0-9_]+)/g;
const HASHTAG_MATCH_RE = /#[A-Za-z0-9_]+/g;

export interface ServiceCaptionTextProps {
  description?: string;
  /** Maximum characters shown before collapsing behind "... more". Pass Infinity to never truncate. */
  maxChars?: number;
  isExpanded: boolean;
  onToggleExpand?: (expanded: boolean) => void;
  /** Optional Instagram-style bold handle shown inline before the caption (e.g. on AgentProfile). */
  prefixHandle?: string;
  /** Optional bold service title shown right after the handle on AgentProfile feed posts. */
  prefixTitle?: string;
  /** Optional custom handler when a user taps a #hashtag. Defaults to filtering /services?all=true&q=#tag. */
  onHashtagClick?: (hashtag: string) => void;
  className?: string;
  hashtagClassName?: string;
}

/**
 * Extracts unique #hashtags from a service description in appearance order.
 */
export function extractHashtags(text?: string): string[] {
  if (!text) return [];
  const matches = text.match(HASHTAG_MATCH_RE) || [];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const tag of matches) {
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(tag);
    }
  }
  return unique;
}

/**
 * Renders an Instagram-style service caption where #hashtags are highlighted
 * cleanly in clickable brand typography (never cramped pills). When a long
 * description is collapsed, any #hashtags in the hidden tail are still surfaced
 * on the description so customers immediately see them without tapping "more".
 */
const ServiceCaptionText: React.FC<ServiceCaptionTextProps> = ({
  description,
  maxChars = 88,
  isExpanded,
  onToggleExpand,
  prefixHandle,
  prefixTitle,
  onHashtagClick,
  className = 'text-[13.5px] sm:text-sm text-[#4A4A5A] dark:text-[#B0B0B0] leading-relaxed break-words [overflow-wrap:anywhere]',
  hashtagClassName = 'font-semibold text-brand-interactive dark:text-brand-accent hover:underline cursor-pointer inline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded',
}) => {
  const navigate = useNavigate();

  const normalized = (description || '').trim();

  const { visibleText, hiddenHashtags, isTruncated } = useMemo(() => {
    if (!normalized) {
      return { visibleText: '', hiddenHashtags: [] as string[], isTruncated: false };
    }

    const needsClamp = Number.isFinite(maxChars) && normalized.length > maxChars;
    if (!needsClamp || isExpanded) {
      return { visibleText: normalized, hiddenHashtags: [] as string[], isTruncated: false };
    }

    // Clamp cleanly without slicing through the middle of a #hashtag or word when possible
    let cutIndex = maxChars;
    const nextSpace = normalized.indexOf(' ', maxChars);
    const prevSpace = normalized.lastIndexOf(' ', maxChars);
    if (prevSpace >= Math.floor(maxChars * 0.6)) {
      cutIndex = prevSpace;
    } else if (nextSpace !== -1 && nextSpace - maxChars <= 10) {
      cutIndex = nextSpace;
    }

    const head = normalized.slice(0, cutIndex).trimEnd();
    const tail = normalized.slice(cutIndex);
    const headTags = new Set(extractHashtags(head).map((t) => t.toLowerCase()));
    const tailTags = extractHashtags(tail)
      .filter((t) => !headTags.has(t.toLowerCase()))
      .slice(0, 4);

    return {
      visibleText: head,
      hiddenHashtags: tailTags,
      isTruncated: true,
    };
  }, [normalized, maxChars, isExpanded]);

  const handleTagTap = (e: React.MouseEvent, tag: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (onHashtagClick) {
      onHashtagClick(tag);
      return;
    }
    navigate(`/services?all=true&q=${encodeURIComponent(tag)}`);
  };

  const renderRichSegment = (segment: string) => {
    const parts = segment.split(HASHTAG_TOKEN_RE);
    return parts.map((part, idx) => {
      if (part.startsWith('#') && /^#[A-Za-z0-9_]+$/.test(part)) {
        return (
          <button
            key={`${part}-${idx}`}
            type="button"
            data-no-card-nav="true"
            onClick={(e) => handleTagTap(e, part)}
            className={hashtagClassName}
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  if (!normalized && !prefixHandle && !prefixTitle) return null;

  const canExpandOrCollapse =
    Boolean(onToggleExpand) && Number.isFinite(maxChars) && normalized.length > maxChars;

  return (
    <div className="space-y-1 min-w-0">
      <p className={className}>
        {prefixHandle && (
          <span className="font-bold text-[#111111] dark:text-white mr-1.5">
            {prefixHandle}
          </span>
        )}
        {prefixTitle && (
          <span className="font-semibold text-[#111111] dark:text-white">
            {prefixTitle}
          </span>
        )}
        {normalized && (prefixHandle || prefixTitle) && (
          <span className="text-[#6C6578] dark:text-[#9A95A6]"> — </span>
        )}
        {normalized && renderRichSegment(visibleText)}
        {isTruncated && (
          <>
            <span>... </span>
            {canExpandOrCollapse && (
              <button
                type="button"
                data-no-card-nav="true"
                aria-expanded={false}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleExpand?.(true);
                }}
                className="font-semibold text-[#6C757D] dark:text-[#9A9AA6] hover:text-brand-interactive cursor-pointer inline focus-visible:outline-none"
              >
                more
              </button>
            )}
          </>
        )}
        {!isTruncated && isExpanded && canExpandOrCollapse && (
          <button
            type="button"
            data-no-card-nav="true"
            aria-expanded={true}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleExpand?.(false);
            }}
            className="ml-1.5 text-xs font-semibold text-[#6C757D] dark:text-[#9A9AA6] hover:text-brand-interactive cursor-pointer inline focus-visible:outline-none"
          >
            less
          </button>
        )}
      </p>

      {/* Surface hidden tail hashtags cleanly beneath collapsed captions so they are always visible */}
      {isTruncated && hiddenHashtags.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] sm:text-[13px] leading-snug">
          {hiddenHashtags.map((tag) => (
            <button
              key={tag}
              type="button"
              data-no-card-nav="true"
              onClick={(e) => handleTagTap(e, tag)}
              className={hashtagClassName}
            >
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ServiceCaptionText;
