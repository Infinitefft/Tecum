import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CreationMessageContent } from './CreationMessageContent';

describe('creation image loading', () => {
  it('uses one skeleton while generating, including an unfinished image marker', () => {
    for (const content of ['', '<img>/api/chat/thread/images/']) {
      const html = renderToStaticMarkup(<CreationMessageContent content={content} threadId='thread' isGenerating />);
      expect(html.match(/aria-label="正在加载图片"/g)).toHaveLength(1);
      expect(html).not.toContain('&lt;img&gt;');
    }
  });

  it('hands loading over to the image without adding a second generating skeleton', () => {
    const content = '已生成图片<img>/api/chat/thread/images/11111111-1111-4111-8111-111111111111</img>';
    const html = renderToStaticMarkup(<CreationMessageContent content={content} threadId='thread' isGenerating />);
    expect(html.match(/aria-label="正在加载图片"/g)).toHaveLength(1);
    expect(html).not.toContain('已生成图片');
  });

  it('does not leave a generating placeholder on a terminal response without images', () => {
    const html = renderToStaticMarkup(<CreationMessageContent content='生成未完成' threadId='thread' />);
    expect(html).toContain('生成未完成');
    expect(html).not.toContain('aria-label="正在加载图片"');
  });
});
