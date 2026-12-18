'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';

/**
 * Renders model output as Markdown. Raw HTML is never rendered (react-markdown
 * ignores it) and the tree is sanitized as a second layer, so model or
 * retrieved text cannot inject script or event handlers.
 */
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="maa-md" style={{ overflowWrap: 'anywhere' }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline text-maa-accent-label">{c}</a>
          ),
          p: ({ children: c }) => <p className="mb-2 last:mb-0">{c}</p>,
          ul: ({ children: c }) => <ul className="mb-2 list-disc pl-5">{c}</ul>,
          ol: ({ children: c }) => <ol className="mb-2 list-decimal pl-5">{c}</ol>,
          h1: ({ children: c }) => <h3 className="mb-2 mt-3 text-base font-semibold text-white">{c}</h3>,
          h2: ({ children: c }) => <h3 className="mb-2 mt-3 text-base font-semibold text-white">{c}</h3>,
          h3: ({ children: c }) => <h4 className="mb-1 mt-2 text-sm font-semibold text-white">{c}</h4>,
          strong: ({ children: c }) => <strong className="font-semibold text-white">{c}</strong>,
          code: ({ children: c }) => <code className="rounded bg-[rgba(255,255,255,0.08)] px-1 py-0.5 text-[12px]">{c}</code>,
          pre: ({ children: c }) => <pre className="mb-2 overflow-x-auto rounded bg-[rgba(0,0,0,0.3)] p-3 text-[12px]">{c}</pre>,
          table: ({ children: c }) => <div className="mb-2 overflow-x-auto"><table className="text-[12px]">{c}</table></div>,
          th: ({ children: c }) => <th className="border border-maa px-2 py-1 text-left">{c}</th>,
          td: ({ children: c }) => <td className="border border-maa px-2 py-1">{c}</td>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
