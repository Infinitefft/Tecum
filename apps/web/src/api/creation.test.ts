import { expect, it, vi } from 'vitest';

import { publicApiClient } from './client';
import { listTemplates } from './creation';

it('游客可以通过公共接口按分类读取发现模板', async () => {
  const get = vi.spyOn(publicApiClient, 'get').mockResolvedValue({ data: { data: [] } });
  const signal = new AbortController().signal;
  try {
    await expect(listTemplates('风景', signal)).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith('/creation/templates', { params: { category: '风景' }, signal });
  } finally {
    get.mockRestore();
  }
});
