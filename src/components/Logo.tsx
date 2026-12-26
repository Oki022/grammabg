import { Link } from "react-router-dom";

const Logo = () => (
  <Link to="/" className="flex items-center" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
    <img src="/logo.png" width={44} height={44} className="mr-2.5 h-11 w-auto" alt="" />
    <span className="font-brand text-xl font-bold tracking-tight text-foreground">
      Gramma<span className="text-primary">BG</span>
    </span>
  </Link>
);

export default Logo;
