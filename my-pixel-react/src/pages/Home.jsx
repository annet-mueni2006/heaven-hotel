import { Link } from "react-router-dom";

const steps = [
  {
    number: "01",
    title: "Choose what you love",
    description: "Explore a menu of freshly prepared favourites and find something for the moment.",
  },
  {
    number: "02",
    title: "Place your order",
    description: "Add your table number, review your order, and send it straight to our kitchen.",
  },
  {
    number: "03",
    title: "Settle in and enjoy",
    description: "Follow your order as our team prepares it with care.",
  },
];

export default function Home() {
  return (
    <main className="home-page">
      <div className="home-shell">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero-copy">
            <p className="eyebrow">Heaven Hotel · Nairobi</p>
            <h1 id="home-title">Good food.<br />Beautiful moments.</h1>
            <p className="home-hero-description">
              Thoughtfully prepared dishes, warm hospitality, and more time to enjoy your visit.
            </p>
            <div className="home-hero-actions">
              <Link className="home-primary-link" to="/menu">
                Explore the menu <span aria-hidden="true">→</span>
              </Link>
              <Link className="home-secondary-link" to="/register">Create a customer account</Link>
            </div>
            <p className="home-hero-note">Freshly prepared and delivered to your table.</p>
          </div>
          <div className="home-hero-image" aria-hidden="true" />
        </section>

        <section className="home-welcome" aria-labelledby="welcome-title">
          <div>
            <p className="eyebrow">A little more than a meal</p>
            <h2 id="welcome-title">Make yourself at home.</h2>
          </div>
          <p>
            Take your time, discover something delicious, and let our team take care of the details.
            Ordering is simple, so you can focus on the good part.
          </p>
        </section>

        <section className="home-how" aria-labelledby="how-title">
          <div className="home-section-heading">
            <div>
              <p className="eyebrow">Easy as one, two, three</p>
              <h2 id="how-title">From menu to table.</h2>
            </div>
            <Link className="home-text-link" to="/menu">Browse the menu <span aria-hidden="true">→</span></Link>
          </div>
          <ol className="home-steps">
            {steps.map((step) => (
              <li className="home-step" key={step.number}>
                <span className="home-step-number" aria-hidden="true">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="home-cta" aria-labelledby="home-cta-title">
          <div>
            <p className="eyebrow">Your table is waiting</p>
            <h2 id="home-cta-title">Find your new favourite.</h2>
          </div>
          <Link className="home-primary-link" to="/menu">
            See what’s cooking <span aria-hidden="true">→</span>
          </Link>
        </section>
      </div>
    </main>
  );
}
