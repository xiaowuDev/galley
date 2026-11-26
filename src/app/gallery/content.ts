export function profileLinks(body: string) {
  const urls = Array.from(body.matchAll(/\]\((https:\/\/[^\s)]+)\)/g), match => match[1]);
  return {
    github: urls.find(url => url.startsWith("https://github.com/")),
    csdn: urls.find(url => url.startsWith("https://blog.csdn.net/")),
  };
}
