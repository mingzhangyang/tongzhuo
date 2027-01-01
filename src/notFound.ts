import { harborScene } from './harbor';

// 字都写在 404.html 里，脚本没跑起来也看得到。
document.getElementById('scene')!.append(harborScene('page', 'lost'));
