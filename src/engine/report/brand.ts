import { APP_NAME } from '../../lib/appInfo.ts';
import type { Report } from './model.ts';

/**
 * Whose document it is. Without a licence every document has the mark of StrataProx at its end;
 * with one it has the company's own logo at the top, its colour, and the line “Created with
 * StrataProx” only if they want it. The emergency sheet has no logo at all: it is read in a hurry.
 */

export interface Logo {
  /** A PNG in base64. */
  png: string;
  width: number;
  height: number;
}
export interface Brand {
  logo: Logo | null;
  /** #rrggbb; '' = none. */
  color: string;
  /** Says at the end what it was made with. */
  credit: boolean;
}

/** public/favicon.svg, as Word takes no SVG. */
export const MARK: Logo = {
  ...{ width: 128, height: 128 },
  png: 'iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAAAXNSR0IArs4c6QAAAERlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAgKADAAQAAAABAAAAgAAAAABIjgR3AAAKFklEQVR4Ae1d3WscVRQ/d3a3206aJmlQSduQiNBWQcRKC2p9sioUP54KVSz4qg/2DxCfxDdRrFDBp4JFBJ8UFdT65BcitoiiqSA2xqQPEjdfHbOZ3bmeM+lsdjeZ3bnJnuzM3XMfkpm5n+f3O3M/zj13VkHnQ87dM3pE552HlIbDCtRhDXpUAfRrUP1KwY7OV2lPiVrDigK9qAEWEbspxG5CK5hQleArb2HqMkpa7aS0yEtHQsEdHD0JjvOs0uoRUDDQkVKlkEYENMxrpb+AILjozU19ipF+YwLzu60pQP/+YbeQP4tv+gug1LB59ZJj0whoPYs9w3nPr7wJi9Ozmy1nkwqwz3WHCi/hm34Wu6m+zVYu+baOAA4RS6DhnFfyXwWY8UxLNFYA7OqfBJU7h2P5mGllkp4PAZw7TIKuvohDw0cmteQMEhfdobFzynFeR/IHDfJJ0m1AgDhRynm6sHPgVn95/kusMtFkMVEP4Lqj+6DofKyUuncbZJEqtoiA1voKlIPHPW9qpl1RbRWg2L//YC5f+Fy6/HZQpiuehoRqxX+0vDj9e6uWtVQAIj+fL3yNk71bWhUicSlFQMM/lYp/vJUSxCrAaref+1be/JSSm7BZ4eSwXH0gbjhwYsopro75MtOPwSczj8MXGOdv2ODiRo3ecBWAs/23cML3xEYZ5Fn2EEAuR3B1MIyrg0+aW79uCKB1vnJyHzYnlPvsI6CD6lPNdoImBSAL345fZdzPPtkbSUDzAa+0cle9xbBhDkDmXSF/I+jseEbchib8OnHWeoDVjZ1raNvfXRcvl5YhQHsHuIE0Hm0g1XqAcFdPyLeM7vXi0AtOXEcxUQ9Q6Bsauy5buhEslv/HreQbpckRlNIPe4DQmUP28y1nvU485DrkHB+tDgGOc6YuWi57AQH03iIxSQFy6MZ1ohdkFhnXEAhd94j7XXsOHHPy+e/XouSqVxDQleoxB/K5470isMjZiAB5bjsqgDsbH8tdryBA3Du4UXCoVwQWORsRIO4dOrTR+FjuegUB4t5BS1B/rwgscjYiQNxjD6BEARpx6Zk74h7nAHJWr2cYbxKUuK9tBjXFyW2PICAK0CNEx4kpChCHTI88FwXoEaLjxBQFiEOmR57nueV0CwrefmYcThwdg92DA6DyBdYqdQW/mbA0B8H1P0FP4akoHbDW1+nCl7D5E3MOfPBHDi5czYMfRD47na5ptTzVt3ccv0bCE+7ZV4TPXn4Q3KG9PBW0KVUv/AvVy18ClP9rkzKd0T/PKjh9qQjXPb6Omq1kevO7ST5RqvbshdyRh/GCTUxWzbl7WMP7J8pQQHMdV2BDhrr9br359WCREqjRg/WPMnVNSvDcoQpbm9kUgMb8tARn5Pa0NGVT7Th1R3VT+ZJkYlMAmvClJuzO9gdNDg/yTWTZFCA15EtDWiLApgBLc/MtK97WSFwWZjnQspArsJV86YdJrjYbl0s2gSwHsglwBTYFeP69a+CV/uVqd+JyyRYQGoQS50hXQrIFkEGIK7ApgOdreOyVb7qqBDVDUMasgRHZkSGI0xrIagkkQcQUHNGZ7L9VpuBkIkuqbiLANgR0UyipOzkCogDJsbIypSiAlbQmF0oUIDlWVqYUBbCS1uRCiQIkx8rKlKIAVtKaXChRgORYWZlSFMBKWpMLJQqQHCsrU4oCWElrcqH49hlvtoE8WsmpkfzayLVpd6ePBaDHLzl9hn5/6PqV9XMHVm0GjbhB6NZMnq0sobgrdPsmz99uhNp2M9O5g2g7OJPnAujNJ592NvLxzSef/26RTwrHfe4g0+cCqNtnI5/Ax26/m+RHPQ61gfPcAWGYyXMBnL7sBH6afP2528KJJdsqgNOXPXz70uTrz9wWTizZFCDqIuV/uhFgUwBOX/YQ0jT5+jO3hRNLNgXg9GUnBUiTrz93WzixZFMA8mWndSxXIF9/Wod3O3CfO8jsuQDyZaePG7ApAfr608cfuqkENUMQ07mDyBCU6XMBYgo266OsMgWbiS6pu4EA2xygG8JIneYIiAKYY2ZVDlEAq+g0F0YUwBwzq3KIAlhFp7kwogDmmFmVQxTAKjrNhREFMMfMqhyiAFbRaS6MKIA5ZlblEAWwik5zYbJ/LsBcZrMcXTh3QB/ZpO8shp/aw6+tcQbWr4SxnwvgRIbK7vK5A/rOIn1q76eZMpukbEMA+7kANkhuFpyCcwf0uf3wNxfwtxe4ApsCcJ8L4AIkKjct5w5ICei3F7gCmwJw+rJzgVFfLrevf31d7a45f3uBTQE4fdnbAdaReGZff5M2cv72ApsCmAgoabuHAJsCcPqybwtczL7+JjJw/vYCmwJw+rKbgLfZtNy+/ibt4vztBTYF4D4XYALgZtKm5dwB2QLIIMQV2BSA/VwAFyJRuSk4dxAZgui3F7gCqyWQGs1+LoALmahcMQVHSMh/GxFgGwJsBMtGmUQBbGTVQCZRAAOwbEwqCmAjqwYyiQIYgGVjUkdrWLFRMJGpPQLEvaNAL7ZPKilsRIC4x+95giiAjewmkIm4xx5ATSVIK0ksRIC4xzmAvmqhbCJSAgQ06AlHO/BbgrSSxEIEtIIJR1WCryyUTURKgABxT/7Gub6h8VlQMJAgjySxBQEN8zdK14bJEFTVSl+yRS6RIxkCyPkXxP2qJTAI3k2WTVJZg0AQXCRZoiMnhb6hseug1LA1Aoog8QhoPXujNDmCCfxoL8DHGeH5+BwSYxMCN7n2SaaoBwDo3z/sFvKTaBzos0lYkaURAVz7L3l+ZRwWp2cpJuoB0CiIDzS82Zhc7qxDgDi+ST7JttYDhJLuc92hHb8qBWPWCS4CAe7+TXqllbsAZrwIjrUeIHyCEbr6YhQp/y1DIOR2jXySLtcsor+8cLWwc+A2pdTR5ji5zy4CuOdz3pv7641mCZqGgFp00R0a+w6V4N7aE7nILAJI/hWvNHk/CrDuUyNNQ0BNxjKUg8dpzKg9kYtMIhByiFxi49eRTwLFKQB43tRMteI/iiuDfzIpuTQaiDvikLiMgyNWAShDeXH690rFPy49QRx86X1OnBF3xGGrVrZUAMoYFlCuPkDjSKuCJC49CIRcIWftyKcWr1sFbCSG7y8s+svzF3B1MCyrg40QSs8zJP9tnPCdQs7mkrQqbhUQm9cdHH0SVO6cGItiIepKRDhM4zrfm5v6yKQBiXqA+gLJTuAvu+8UdpI/KRzBPzvq4+V6exEg2z5O9l7zSv5pf3n6F9PajXuAhgpWN5DOKg0vyFZyAzL8N7ilS7t6uLHTYNs3rXhrCrBWWwGHhpPgOGeUViewZxD3sjVsOneFblyh9xY68GBX/ykWHG7pbqWCTilAfRtyu/YcuA/yueMqgDtx0ngIu6lRrKhfg+rHuYMMGfVoNV3jWL5CJ3bo0Ab57eOk7mrouV2pfv3fwt8/YvJqU5Yt3f4PowBlSl6obtEAAAAASUVORK5CYII=', // prettier-ignore
};

export const LOGO_MAX = { width: 1600, height: 1600, bytes: 400_000 };
export const isColor = (text: unknown): text is string =>
  typeof text === 'string' && /^#[0-9a-f]{6}$/.test(text);

/** The colour for text; '' when it could not be read on white paper, and only lines have it. */
export function inkOf(color: string): string {
  if (!isColor(color)) return '';
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05) >= 4.5 ? color : '';
}

/** How it is drawn, from whose it is. `footer.madeBy` '' = nobody is named. */
export type Look = Pick<Report, 'logo' | 'mark' | 'color'>;
export function lookOf(brand: Brand | null, level?: Report['level']): Look {
  if (level === 'emergency') return {};
  if (!brand) return { mark: MARK };
  return {
    ...(brand.logo ? { logo: brand.logo } : {}),
    ...(brand.color ? { color: brand.color } : {}),
    ...(brand.credit ? { mark: MARK } : {}),
  };
}

type Footer = Report['footer'];
export const footerOf = (footer: Footer, brand: Brand | null): Footer =>
  brand && !brand.credit ? { ...footer, madeBy: '' } : footer;

/** “Created with StrataProx by …” with a space behind it, or nothing. */
export const creditOf = ({ madeBy, author, org }: Footer): string =>
  madeBy ? `${madeBy} ${author} ${org}. ` : '';

/** The size in a box, never larger than it is. */
export function within({ width, height }: Logo, box: { width: number; height: number }) {
  const scale = Math.min(box.width / width, box.height / height, 1);
  return { width: width * scale, height: height * scale };
}
export const MARK_ALT = APP_NAME;
