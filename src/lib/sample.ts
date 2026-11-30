/**
 * 內建範例資料（以批次匯入的同一種格式表示，載入時走同一條解析流程）
 * 1. 三年級 60 公尺 男子組｜預賽＋決賽制：2 組預賽 × 5 人
 * 2. 三年級 60 公尺 女子組｜預賽＋決賽制：2 組預賽 × 5 人
 * 3. 一年級 50 公尺 男女混合｜直接決賽制：1 組 6 道
 */
const BOYS = ['王小明', '李大華', '陳志豪', '林冠宇', '黃柏翰', '張家銘', '劉承恩', '吳宇軒', '蔡宗翰', '楊子睿'];
const GIRLS = ['陳欣怡', '林雅婷', '黃詩涵', '張芷瑜', '李佩珊', '王語彤', '劉亭妤', '吳佳穎', '蔡宜庭', '楊品妍'];
const FIRST = ['林小安', '陳小宇', '黃小語', '張小睿', '李小彤', '王小哲'];

export function sampleText(): string {
  const out: string[] = [];
  const add = (...c: (string | number)[]) => out.push(c.join('\t'));
  const prelim = (event: string, gender: string, names: string[]) => {
    names.forEach((n, i) => {
      const heat = i < 5 ? '第一組' : '第二組';
      add(event, gender, '預賽', heat, (i % 5) + 1, 301 + (i % 5), n);
    });
  };
  prelim('三年級 60 公尺', '男', BOYS);
  prelim('三年級 60 公尺', '女', GIRLS);
  FIRST.forEach((n, i) => add('一年級 50 公尺', '混合', '直接決賽', '第一組', i + 1, 101 + (i % 3), n));
  return out.join('\n');
}
