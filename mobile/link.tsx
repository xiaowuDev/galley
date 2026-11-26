import type { AnchorHTMLAttributes } from "react";

// 离线页直接走 WebView 的本地导航与返回历史。
export default function Link({ prefetch, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }) {
  void prefetch;
  return <a {...props} />;
}
