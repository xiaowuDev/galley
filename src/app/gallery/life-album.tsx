import { ZoomImage } from "../../render/client/image";

const albums = [
  {
    title: "我的猫",
    className: "galley-album-cats",
    photos: [
      { file: "cat-portrait", caption: "看镜头", alt: "我的猫坐在浅色靠垫旁，歪着头看镜头" },
      { file: "cat-sofa", caption: "沙发上的一只爪", alt: "猫趴在灰色沙发靠背上，一只前爪垂下来" },
      { file: "cat-asleep", caption: "睡成一团", alt: "猫蜷在被子上睡着了，蓬松的尾巴环在身前" },
    ],
  },
  {
    title: "王者荣耀",
    className: "galley-album-games",
    photos: [
      { file: "game-profile", caption: "我的游戏主页", alt: "我的王者荣耀个人主页，截图里记录着 2925 场对战" },
      { file: "game-ying", caption: "影的战绩", alt: "英雄影的个人荣誉页，截图里是 133 场对战和 63.2% 胜率" },
    ],
  },
];

export function LifeAlbum() {
  return <section id="life-album" className="galley-deck-frame galley-album-sheet" aria-labelledby="life-album-title">
    <header className="galley-album-header">
      <h2 id="life-album-title">生活相册</h2>
      <p>我喜欢玩《王者荣耀》，也喜欢在家陪猫。有空就出门散步。</p>
    </header>
    <div className="galley-album-groups">
      {albums.map(album => <section key={album.title} className={album.className}>
        <h3>{album.title}</h3>
        <div className="galley-album-photos">
          {album.photos.map(photo => <ZoomImage key={photo.file} src={`/art/deck/life/${photo.file}.webp`} alt={photo.alt} caption={photo.caption} />)}
        </div>
      </section>)}
    </div>
  </section>;
}
