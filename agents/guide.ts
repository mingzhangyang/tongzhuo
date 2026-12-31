// 页面不知道自己会部署在哪，所以地址在打开时填。没有脚本时，文字里写了怎么算出来。
document.querySelectorAll('[data-origin]').forEach((element) => {
  element.textContent = element.textContent!.replaceAll('https://THIS-SITE', location.origin);
});
