import { Link } from "react-router-dom";

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>好紀錄帶得走，壞紀錄洗不掉。</h1>
        <p>
          房東、社團、接案平台把你的履約紀錄寫上 ME Network，綁在你的 <b>ME ID</b> 而不是錢包地址。
          借款時你用零知識證明告訴借貸方「我的信用分數過門檻」，<b>不公開分數、不公開紀錄內容</b>；
          換了錢包，紀錄還是跟著你。
        </p>
      </section>
      <section className="roles">
        <Link to="/me" className="role card">
          <h2>持有者</h2>
          <p>綁定 ME ID、查看我的信用護照、在瀏覽器裡產生證明。</p>
        </Link>
        <Link to="/issuer" className="role card">
          <h2>簽發方</h2>
          <p>房東 / 社團 / 接案平台：申請成為簽發方，為持有者簽發履約紀錄。</p>
        </Link>
        <Link to="/lend" className="role card">
          <h2>借貸方</h2>
          <p>出示證明就能降低抵押：150% → 100% → 50%。</p>
        </Link>
      </section>
      <section className="card how">
        <h3>為什麼藏不住負面紀錄？</h3>
        <p>
          每筆紀錄上鏈時，合約把它的承諾值串進該 ME ID 的 Poseidon 累加器。證明時電路必須用你的<b>全部</b>紀錄、
          依原順序重算出同一個累加器，少一筆或改一筆都對不上，證明就無法產生。
        </p>
      </section>
    </>
  );
}
