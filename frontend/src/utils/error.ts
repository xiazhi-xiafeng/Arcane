/** 提取错误消息的工具函数，支持 axios 错误响应 */
export function getErrorMessage(err: unknown): string {
  // 优先提取 axios 错误响应中的业务错误消息
  if (typeof err === 'object' && err !== null) {
    const axiosErr = err as { response?: { data?: { error?: { message?: string }; message?: string } } };
    if (axiosErr.response?.data?.error?.message) {
      return axiosErr.response.data.error.message;
    }
    if (axiosErr.response?.data?.message) {
      return axiosErr.response.data.message;
    }
  }
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return '未知错误';
}
