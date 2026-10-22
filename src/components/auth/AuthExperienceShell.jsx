import { Link } from 'react-router-dom';

const EXPERIENCE_CONTENT = {
  buyer: {
    eyebrow: 'A more thoughtful way to shop',
    title: 'Find the good in every local purchase.',
    copy: 'Discover Davao businesses and shop with the confidence of a marketplace built around trust.',
    image: '/images/auth/trustnest-living-room.webp',
    detailImage: '/images/auth/trustnest-dining-room.webp',
    marker: 'Find the things you love for the place you call home.',
    markerIcon: 'ti-heart',
  },
  storeHub: {
    eyebrow: 'Home Essential & Tools Portal Store Hub',
    title: 'Your business workspace starts here.',
    copy: 'One secure entry for the people invited to manage a business, serve customers, and fulfill deliveries.',
    marker: 'Grow your store. Reach more homes.',
    markerIcon: 'ti-building-store',
    image: '/images/auth/store-hub-handshake.png',
    detailImage: '/images/auth/store-hub-business-interior.png',
  },
};

export default function AuthExperienceShell({ children, experience = 'buyer' }) {
  const content = EXPERIENCE_CONTENT[experience] ?? EXPERIENCE_CONTENT.buyer;

  return (
    <div className={`tn-auth ${experience === 'storeHub' ? 'tn-auth--store-hub' : 'tn-auth--buyer'}`}>
      <aside className="tn-auth__visual" aria-label={`${experience === 'storeHub' ? 'Store Hub' : 'Home Essential & Tools Portal'} introduction`}>
        {content.image && <img className="tn-auth__image" src={content.image} alt="" />}
        <div className="tn-auth__shade" />
        {content.detailImage && (
          <div className="tn-auth__image-detail" aria-hidden="true">
            <img src={content.detailImage} alt="" loading="lazy" />
          </div>
        )}
        <div className="tn-auth__visual-content">
          <div className="tn-auth__message">
            <p className="tn-auth__eyebrow">{content.eyebrow}</p>
            <h2>{content.title}</h2>
            <p className="tn-auth__copy">{content.copy}</p>
          </div>
          <div className="tn-auth__caption">
            <span className="tn-auth__caption-mark" aria-hidden="true"><i className={`ti ${content.markerIcon}`} /></span>
            <span>{content.marker}</span>
          </div>
        </div>
      </aside>

      <section className="tn-auth__form-panel">
        <div className="tn-auth__form-topline">
          <span>{experience === 'storeHub' ? 'BUSINESS ACCESS' : 'WELCOME BACK'}</span>
          <Link to="/">Back to marketplace <span aria-hidden="true">↗</span></Link>
        </div>
        <div className="tn-auth__form-content">{children}</div>
      </section>
    </div>
  );
}
