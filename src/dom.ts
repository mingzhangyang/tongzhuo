type Child = Node | string | null | false | undefined;
type Props = Record<string, unknown>;

/** 造一个元素。文字都走文本节点，所以聊天里写什么都不会变成标签。 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2), value as EventListener);
    } else if (value === true) {
      element.setAttribute(key, '');
    } else if (value !== false && value != null) {
      element.setAttribute(key, String(value));
    }
  }
  element.append(...children.filter((child): child is Node | string => child !== null && child !== false && child !== undefined));
  return element;
}

/** 只能传写死在代码里的图，不能拼进别人写的字。 */
export function svg(markup: string): SVGSVGElement {
  const template = document.createElement('template');
  template.innerHTML = markup.trim();
  return template.content.firstElementChild as SVGSVGElement;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 没有 https 的本地地址用不了剪贴板接口，比如手机连电脑试玩。
    const area = h('textarea', { class: 'visually-hidden', readonly: true });
    area.value = text;
    document.body.append(area);
    area.select();
    const isCopied = document.execCommand('copy');
    area.remove();
    return isCopied;
  }
}

/** 一个点了就复制的按钮，复制好了会说一声。 */
export function copyButton(label: string, text: () => string, className = 'button'): HTMLButtonElement {
  const button = h('button', { type: 'button', class: className }, label);
  let timer = 0;
  button.addEventListener('click', async () => {
    button.textContent = (await copyText(text())) ? '复制好了' : '没复制成，请长按文字复制';
    clearTimeout(timer);
    timer = window.setTimeout(() => { button.textContent = label; }, 1_800);
  });
  return button;
}
