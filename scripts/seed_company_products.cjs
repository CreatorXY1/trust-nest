require('dotenv').config();
const { Pool } = require('pg');

const EXCHANGE_RATE = 59.9214;

const productsData = [
    // ----------------------------------------------------
    // Mandaue Foam (Furniture & Home Essentials)
    // ----------------------------------------------------
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Sofia 3-Seater Velvet Sofa',
        description: 'Enrich your living room with the Sofia 3-Seater Velvet Sofa. Featuring deep cushioning, plush velvet upholstery, and a robust solid wood frame, this sofa offers a luxurious feel and contemporary aesthetic.',
        category: 'Furniture',
        condition: 'NEW',
        seller_price: 14999.00,
        seller_original_price: 17645.00,
        discount: 15,
        stock: 15,
        specs: [
            'Dimensions: 180cm x 85cm x 80cm',
            'Material: Premium velvet fabric, solid wood internal structure',
            'Legs: Solid rubberwood legs with gold accents',
            'Seating Comfort: High-density foam cushion'
        ],
        images: [
            'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1493663284031-b7e3aefcae8e?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Orthopedic Memory Foam Mattress',
        description: 'Experience deep, restful sleep with our Orthopedic Memory Foam Mattress. Engineered with cool-gel memory foam to regulate body temperature and contour to your body shape for pressure relief.',
        category: 'Bedding & Sleep',
        condition: 'NEW',
        seller_price: 8499.00,
        seller_original_price: 10623.00,
        discount: 20,
        stock: 30,
        specs: [
            'Thickness: 10 Inches',
            'Material: Cool-gel infused memory foam + high-density support foam',
            'Cover: Breathable organic cotton cover',
            'Benefits: Relieves pressure points and supports spinal alignment'
        ],
        images: [
            'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1540518614846-7eded433c457?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Nordic Wooden Dining Table',
        description: 'Bring clean Scandinavian design to your home with the Nordic Dining Table. Constructed from solid oak for durabilty and warmth, this dining table seats up to 6 people comfortably.',
        category: 'Furniture',
        condition: 'NEW',
        seller_price: 11500.00,
        seller_original_price: 12777.00,
        discount: 10,
        stock: 8,
        specs: [
            'Dimensions: 140cm x 80cm x 75cm',
            'Material: Solid oak wood tabletop, sturdy wooden legs',
            'Seats: Up to 6 people comfortably',
            'Finish: Natural oak protective matte finish'
        ],
        images: [
            'https://images.unsplash.com/photo-1615066390971-03e4e1c36ddf?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1577140917170-285929fb55b7?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1530018607912-eff2df114f11?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Ergonomic Office Chair',
        description: 'Upgrade your work-from-home setup with our Ergonomic Office Chair. Built with breathable mesh, lumbar support, and highly adjustable arms to reduce fatigue during long working hours.',
        category: 'Furniture',
        condition: 'NEW',
        seller_price: 4999.00,
        seller_original_price: 6665.00,
        discount: 25,
        stock: 25,
        specs: [
            'Backrest: High-back breathable mesh with adjustable lumbar support',
            'Armrests: 3D adjustable armrests (height and angle)',
            'Base: Sturdy chrome base with smooth-rolling nylon casters',
            'Tilt Mechanism: Multi-functional tilt lock with tension control'
        ],
        images: [
            'https://images.unsplash.com/photo-1505797149-43b0069ec26b?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1580481072645-022f9a6dbf27?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1616046229478-9901c5536a45?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Modern Ceramic Vase Set',
        description: 'Add a contemporary minimal accent to your shelves or tables with this matte ceramic vase set. Includes three beautifully crafted vases of varying heights.',
        category: 'Home Decor',
        condition: 'NEW',
        seller_price: 1299.00,
        seller_original_price: 1528.00,
        discount: 15,
        stock: 40,
        specs: [
            'Set Includes: 3 ceramic vases of varying heights (15cm, 20cm, 25cm)',
            'Finish: Matte textured ceramic glaze',
            'Colors: Off-white, beige, and terracotta',
            'Style: Minimalist modern'
        ],
        images: [
            'https://images.unsplash.com/photo-1578500494198-246f612d3b3d?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1612196808214-b8e1d6145a8c?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1603006905393-0d49826f6345?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Luxury Goose Down Pillow',
        description: 'Provide yourself with the luxury sleep of a five-star hotel. Our goose down pillow is medium-soft, providing premium neck support and optimal softness.',
        category: 'Bedding & Sleep',
        condition: 'NEW',
        seller_price: 1850.00,
        seller_original_price: 2055.00,
        discount: 10,
        stock: 50,
        specs: [
            'Filling: 90% white goose down, 10% small feathers',
            'Cover: 100% long-staple Egyptian cotton, 500 thread count',
            'Firmness: Medium-soft, ideal for side and back sleepers',
            'Certification: Hypoallergenic and skin-friendly'
        ],
        images: [
            'https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1616627561950-9f746e330187?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1540518614846-7eded433c457?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Cast Iron Skillet Set',
        description: 'This heavy-duty cast iron skillet set is essential for any kitchen. Pre-seasoned and ready to use, these pans are perfect for searing, frying, baking, or grilling.',
        category: 'Kitchen & Dining',
        condition: 'NEW',
        seller_price: 2450.00,
        seller_original_price: 2987.00,
        discount: 18,
        stock: 12,
        specs: [
            'Set Includes: 8-inch, 10-inch, and 12-inch pre-seasoned skillets',
            'Material: Heavy-duty cast iron for even heat distribution',
            'Heat Source: Suitable for gas, electric, induction, oven, and campfire',
            'Features: Dual pour spouts and helper handles'
        ],
        images: [
            'https://images.unsplash.com/photo-1599940824399-b87987ceb72a?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1590794056226-79ef3a8147e1?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Premium Bamboo Organizer Drawers',
        description: 'Maximize space and de-clutter your tabletop or vanity with this natural bamboo storage system. Features three spacious slide drawers.',
        category: 'Home Decor',
        condition: 'NEW',
        seller_price: 950.00,
        seller_original_price: 1079.00,
        discount: 12,
        stock: 20,
        specs: [
            'Material: 100% natural, sustainable organic bamboo',
            'Configuration: 3 stackable drawers with sliding dividers',
            'Usage: Ideal for vanity, office desk, or kitchen organization',
            'Finish: Water-resistant, smooth clear protective coating'
        ],
        images: [
            'https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Minimalist Bedside Nightstand',
        description: 'This bedside cabinet features a clean mid-century modern look with walnut veneer finish and tapered solid pinewood legs. Fits perfectly in any bedroom.',
        category: 'Furniture',
        condition: 'NEW',
        seller_price: 3200.00,
        seller_original_price: 3764.00,
        discount: 15,
        stock: 14,
        specs: [
            'Dimensions: 40cm x 40cm x 55cm',
            'Drawers: 2 smooth-gliding drawers with brass handles',
            'Material: MDF wood with high-quality walnut veneer finish',
            'Legs: Angled solid pinewood legs'
        ],
        images: [
            'https://images.unsplash.com/photo-1532372320572-cda25653a26d?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1616486029423-aaa4789e8c9a?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1617806118233-18e1db207f62?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'jeffreylinggutan@gmail.com',
        name: 'Quilted Mattress Protector',
        description: 'Keep your bed clean and protected with our 100% waterproof mattress protector. The breathable cotton top provides extra comfort and prevents sliding.',
        category: 'Bedding & Sleep',
        condition: 'NEW',
        seller_price: 1450.00,
        seller_original_price: 1611.00,
        discount: 10,
        stock: 35,
        specs: [
            'Size: Fit for Double/Queen (60x75 inches), up to 16-inch depth',
            'Material: 100% waterproof TPU backing with cotton top',
            'Filling: Hollow-fiber quilted loft for extra cushioning',
            'Care: Machine washable, tumble dry low'
        ],
        images: [
            'https://images.unsplash.com/photo-1629949009765-40fc74c9ec21?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=800&q=80'
        ]
    },

    // ----------------------------------------------------
    // Soworthy Marketing Corporation (Safety & Security Tools)
    // ----------------------------------------------------
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'Premium ABC Dry Powder Fire Extinguisher (10lbs)',
        description: 'Ensure safety in your office or home with our heavy-duty ABC dry chemical powder fire extinguisher. Certified and approved for fighting Class A, B, and C fires.',
        category: 'Fire Safety',
        condition: 'NEW',
        seller_price: 2450.00,
        seller_original_price: 2882.00,
        discount: 15,
        stock: 50,
        specs: [
            'Capacity: 10 lbs (4.5 kg)',
            'Agent: Monoammonium Phosphate dry chemical powder',
            'Rating: 4A:60B:C, effective against class A, B, and C fires',
            'Features: Pressure gauge indicator, heavy-duty wall mounting bracket'
        ],
        images: [
            'https://images.unsplash.com/photo-1606206591513-adbfdd57dfc6?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1516216628859-9bccecad13e7?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'HD 1080P Outdoor Security IP Camera',
        description: 'Keep your property monitored 24/7. This weatherproof IP security camera delivers sharp 1080p video, night vision, and motion-activated alerts directly to your phone.',
        category: 'Surveillance',
        condition: 'NEW',
        seller_price: 3200.00,
        seller_original_price: 4000.00,
        discount: 20,
        stock: 25,
        specs: [
            'Resolution: Full HD 1080P (1920x1080) at 30fps',
            'Weatherproof: IP66 waterproof and dustproof metal housing',
            'Night Vision: Smart IR-cut with 30m range and color night mode',
            'Connectivity: 2.4GHz WiFi & RJ45 Ethernet port, cloud + MicroSD support'
        ],
        images: [
            'https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1524413840807-0c3cb6fa808d?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1483821838526-8d9756a6e1ed?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'Professional 20V Cordless Drill Driver',
        description: 'Take on drilling and driving tasks with ease. This 20V cordless drill includes a variable speed trigger, keyless chuck, and double battery packs to avoid interruptions.',
        category: 'Electrical Tools',
        condition: 'NEW',
        seller_price: 4800.00,
        seller_original_price: 5333.00,
        discount: 10,
        stock: 15,
        specs: [
            'Voltage: 20V MAX Lithium-Ion battery',
            'Chuck Size: 3/8-inch (10mm) keyless chuck',
            'Torque Settings: 25+1 position clutch, max torque 35 N.m',
            'Accessories: Includes 2x batteries, fast charger, and 30-pc bit set'
        ],
        images: [
            'https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1572981779307-38b8cabb2407?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'Wireless Intercom Walkie-Talkie Set',
        description: 'Reliable communication for security, construction, and events. These UHF handheld walkie-talkies feature a strong antenna and clear audio output over long distances.',
        category: 'Communication',
        condition: 'NEW',
        seller_price: 2150.00,
        seller_original_price: 2443.00,
        discount: 12,
        stock: 30,
        specs: [
            'Frequency Range: UHF 400-470MHz, 16 pre-programmed channels',
            'Range: Up to 5km range in open fields, 1-2km in urban areas',
            'Battery: 1500mAh rechargeable Li-ion, up to 18 hours usage',
            'Package Includes: 2x walkie-talkies, 2x belt clips, 2x charging docks'
        ],
        images: [
            'https://images.unsplash.com/photo-1615840287214-7fe58a8f3685?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1534224039826-c7a0dea0e66a?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1563770660941-20978e870e26?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'Solar-powered LED Floodlight (100W)',
        description: 'Illuminate your yards, driveways, or warehouses with zero electric cost. This 100W solar floodlight charging automatically by day and shining brightly by night.',
        category: 'Electrical Tools',
        condition: 'NEW',
        seller_price: 1890.00,
        seller_original_price: 2223.00,
        discount: 15,
        stock: 45,
        specs: [
            'LED Power: 100W high-brightness SMD LEDs',
            'Solar Panel: 6V 15W Polycrystalline silicon panel',
            'Battery: 3.2V 12000mAh LiFePO4 battery, 10-12 hours runtime',
            'Protection: IP67 waterproof with remote control and light sensor'
        ],
        images: [
            'https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1569003339405-ea396a5a8a90?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1542338106-4b149db60333?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'Smart Photoelectric Smoke Detector',
        description: 'Protect your family and property. This photoelectric sensor is highly responsive to slow, smoldering fires. Includes a 10-year built-in battery.',
        category: 'Fire Safety',
        condition: 'NEW',
        seller_price: 1150.00,
        seller_original_price: 1277.00,
        discount: 10,
        stock: 60,
        specs: [
            'Sensor Type: Photoelectric sensor for early smoldering fire detection',
            'Alarm Sound: 85dB alarm speaker with flashing red LED',
            'Battery Life: 10-year built-in lithium battery',
            'Certification: EN14604 standard compliant, easy ceiling mounting'
        ],
        images: [
            'https://images.unsplash.com/photo-1606206591513-adbfdd57dfc6?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1524413840807-0c3cb6fa808d?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: '8-Channel NVR Security Camera System',
        description: 'Complete security surveillance kit for home or business. PoE connectivity allows quick and single-wire camera installation, including local hard drive recording.',
        category: 'Surveillance',
        condition: 'NEW',
        seller_price: 14500.00,
        seller_original_price: 17682.00,
        discount: 18,
        stock: 10,
        specs: [
            'Channels: 8-channel PoE NVR with 2TB hard drive pre-installed',
            'Cameras Included: 4x 4MP indoor/outdoor PoE dome cameras',
            'App Monitoring: Remote view via iOS/Android app with motion alerts',
            'Features: Smart human/vehicle detection, two-way audio'
        ],
        images: [
            'https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1524413840807-0c3cb6fa808d?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1483821838526-8d9756a6e1ed?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'Digital Laser Distance Measure (60m)',
        description: 'Ditch the steel measuring tape. This laser measure takes distance, area, and volume calculations in milliseconds, with an easy-to-read backlit LCD screen.',
        category: 'Electrical Tools',
        condition: 'NEW',
        seller_price: 1599.00,
        seller_original_price: 1881.00,
        discount: 15,
        stock: 20,
        specs: [
            'Range: 0.05m to 60m measuring distance',
            'Accuracy: +/- 1.5mm high precision laser sensor',
            'Functions: Distance, area, volume, and indirect Pythagorean measurement',
            'Display: 2-inch backlit LCD screen, dustproof/waterproof IP54'
        ],
        images: [
            'https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1572981779307-38b8cabb2407?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'Emergency Fire Blanket (1.2m x 1.2m)',
        description: 'Quickly smother small liquid, grease, or electrical fires. Essential safety gear for household kitchens, campers, and garages. Easy to use with no training required.',
        category: 'Fire Safety',
        condition: 'NEW',
        seller_price: 650.00,
        seller_original_price: 722.00,
        discount: 10,
        stock: 100,
        specs: [
            'Dimensions: 1.2m x 1.2m (47x47 inches)',
            'Material: 100% high-quality fiberglass fabric, non-toxic',
            'Working Temp: Insulates heat up to 550 degrees Celsius',
            'Usage: Ideal for kitchen fire suppression, easy-pull quick release tabs'
        ],
        images: [
            'https://images.unsplash.com/photo-1606206591513-adbfdd57dfc6?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1516216628859-9bccecad13e7?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'soworthymarketingcorp@gmail.com',
        name: 'Industrial Multi-Pocket Tool Backpack',
        description: 'Organize and carry your electrical and mechanical tools in a comfortable, heavy-duty backpack. Heavy molded plastic bottom prevents damage from water and drops.',
        category: 'Electrical Tools',
        condition: 'NEW',
        seller_price: 2899.00,
        seller_original_price: 3294.00,
        discount: 12,
        stock: 15,
        specs: [
            'Pockets: 48 internal and external pockets for organized storage',
            'Base: Molded waterproof hard plastic bottom prevents damage',
            'Material: 1680D ballistic polyester with reinforced double stitching',
            'Comfort: Padded back panel and breathable shoulder straps'
        ],
        images: [
            'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1622560480605-d83c853bc5c3?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1547949003-9792a18a2601?auto=format&fit=crop&w=800&q=80'
        ]
    },

    // ----------------------------------------------------
    // Fiesta Appliance Buhangin (Appliances & Electronics)
    // ----------------------------------------------------
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta Double Door Inverter Refrigerator (11 cu. ft.)',
        description: 'Keep your groceries fresh with maximum energy efficiency. This 11 cu. ft. double door refrigerator utilizes a smart digital inverter to minimize power draw and cooling noise.',
        category: 'Large Appliances',
        condition: 'NEW',
        seller_price: 22500.00,
        seller_original_price: 26470.00,
        discount: 15,
        stock: 8,
        specs: [
            'Capacity: 11 cu. ft. (311 Liters)',
            'Technology: Digital Inverter Compressor with 10-year warranty',
            'Cooling System: Multi-airflow cooling with deodorizer',
            'Shelves: Tempered glass spill-proof shelves'
        ],
        images: [
            'https://images.unsplash.com/photo-1571175482081-068b3a243c77?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1532502750950-8b0fb6c52a42?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta 55-inch Ultra HD 4K Smart TV',
        description: 'Bring cinematic entertainment to your home. Enjoy crisp 4K visual resolution combined with Google TV support for seamless streaming of Netflix, YouTube, and more.',
        category: 'Entertainment',
        condition: 'NEW',
        seller_price: 26999.00,
        seller_original_price: 32925.00,
        discount: 18,
        stock: 12,
        specs: [
            'Screen Size: 55-inch LED Display',
            'Resolution: Ultra HD 4K (3840x2160)',
            'Operating System: Google TV with built-in Assistant & Chromecast',
            'Audio: Dolby Atmos speaker system, HDMI eARC, Optical Out'
        ],
        images: [
            'https://images.unsplash.com/photo-1593305841991-05c297ba4575?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1593784991095-a205069470b6?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1509281373149-e957c6296406?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta Fully Automatic Top Load Washing Machine (8.5kg)',
        description: 'Simplify laundry day with a fully automatic washing machine. It adjusts water intake based on load size and uses a diamond stainless steel drum to wash fabrics gently.',
        category: 'Large Appliances',
        condition: 'NEW',
        seller_price: 13800.00,
        seller_original_price: 15681.00,
        discount: 12,
        stock: 15,
        specs: [
            'Capacity: 8.5 kg wash load',
            'Drum Type: Stainless steel diamond drum prevents fabric tearing',
            'Programs: 8 preset washing cycles including quick wash',
            'Motor: Smart Inverter Motor for quiet and durable performance'
        ],
        images: [
            'https://images.unsplash.com/photo-1610557892470-76d74ae6221a?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1582738411706-bfc8e691d1c2?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta Split-Type Inverter Air Conditioner (1.5 HP)',
        description: 'Maintain a cool, comfortable indoor environment. Built with a full DC inverter compressor to deliver quiet operation and significant electricity savings.',
        category: 'Large Appliances',
        condition: 'NEW',
        seller_price: 28500.00,
        seller_original_price: 35625.00,
        discount: 20,
        stock: 10,
        specs: [
            'Cooling Capacity: 1.5 Horsepower',
            'Inverter Grade: Full DC Inverter with up to 60% energy saving',
            'Filter System: 3-in-1 anti-allergen and PM2.5 dust filter',
            'Warranty: 1 year parts & labor, 5 years on rotary compressor'
        ],
        images: [
            'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1524413840807-0c3cb6fa808d?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta Digital Air Fryer (5.5 Liters)',
        description: 'Cook delicious crispy meals with up to 85% less oil. The digital touch screen provides 8 built-in cooking presets for french fries, chicken, steak, and more.',
        category: 'Kitchen & Dining',
        condition: 'NEW',
        seller_price: 3450.00,
        seller_original_price: 4058.00,
        discount: 15,
        stock: 22,
        specs: [
            'Capacity: 5.5 Liters basket capacity',
            'Control Panel: Smart touch LED display with 8 cooking presets',
            'Temperature Range: 80 to 200 degrees Celsius',
            'Safety: Auto-shutoff, cool-touch handle, non-stick basket'
        ],
        images: [
            'https://images.unsplash.com/photo-1621972750749-0fbb1abb7736?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1606787366850-de6330128bfc?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta Multi-Function Electric Oven (30L)',
        description: 'Bake, roast, and toast with precision. Features double glass insulation door to retain heat and double heaters at top and bottom for even baking.',
        category: 'Kitchen & Dining',
        condition: 'NEW',
        seller_price: 4200.00,
        seller_original_price: 4666.00,
        discount: 10,
        stock: 18,
        specs: [
            'Capacity: 30 Liters inner capacity',
            'Power: 1500W heating element, 4-stage switch heating control',
            'Timer: 60-minute timer with alarm bell, auto shutoff',
            'Accessories: Includes baking tray, wire rack, tray handle, and rotisserie kit'
        ],
        images: [
            'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1574362848149-11496d93a7c7?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1606787366850-de6330128bfc?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta Professional Blender & Smoothie Maker',
        description: 'Easily crush ice, frozen fruits, and leafy greens. The 1200W commercial-grade motor combined with 6-point stainless steel blades makes perfect smoothies in seconds.',
        category: 'Kitchen & Dining',
        condition: 'NEW',
        seller_price: 2850.00,
        seller_original_price: 3353.00,
        discount: 15,
        stock: 25,
        specs: [
            'Motor Power: 1200W high-speed professional copper motor',
            'Pitcher Capacity: 2.0 Liters BPA-free tritan jar',
            'Blades: 6-point stainless steel crushing blades',
            'Control: 3 speeds + pulse function'
        ],
        images: [
            'https://images.unsplash.com/photo-1578643463396-0997cb5328c1?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta 2.1 Channel Soundbar with Subwoofer',
        description: 'Complete your home entertainment audio setup. Features a dedicated wired subwoofer to deliver rich, deep bass for movies, sports, and music playlists.',
        category: 'Entertainment',
        condition: 'NEW',
        seller_price: 6499.00,
        seller_original_price: 8123.00,
        discount: 20,
        stock: 20,
        specs: [
            'Output Power: 120W Peak Power speaker output',
            'Subwoofer: 6.5-inch wired deep bass subwoofer',
            'Connectivity: Bluetooth 5.0, HDMI ARC, Optical, AUX, USB input',
            'Sound Modes: News, Movie, and Music EQ sound profiling'
        ],
        images: [
            'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1593305841991-05c297ba4575?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta Single Burner Induction Cooker',
        description: 'Cook safer and faster. Induction heating heats only the cookware directly, reducing energy waste and leaving the glass surface cool to the touch.',
        category: 'Kitchen & Dining',
        condition: 'NEW',
        seller_price: 1999.00,
        seller_original_price: 2221.00,
        discount: 10,
        stock: 40,
        specs: [
            'Power: 2000W fast heating induction coil',
            'Surface: Premium crystal glass cooktop plate',
            'Control: Touch sensor panel with 6 pre-set cooking programs',
            'Features: Child safety lock, auto pot detection, overheat protection'
        ],
        images: [
            'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1574362848149-11496d93a7c7?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1606787366850-de6330128bfc?auto=format&fit=crop&w=800&q=80'
        ]
    },
    {
        company_email: 'laurencerelatado@gmail.com',
        name: 'Fiesta Chest Freezer (7 cu. ft.)',
        description: 'Ideal storage freezer for small businesses or bulk buying. Dual-temperature control allows adjusting from refrigerator cooling to deep freeze settings.',
        category: 'Large Appliances',
        condition: 'NEW',
        seller_price: 15900.00,
        seller_original_price: 18705.00,
        discount: 15,
        stock: 5,
        specs: [
            'Capacity: 7 cu. ft. storage volume',
            'Dual Function: Fridge and Freezer adjustable thermostat',
            'Cooling: Fast freezing wall design with eco-friendly refrigerant',
            'Details: Key lock handle, removable wire basket, drain plug'
        ],
        images: [
            'https://images.unsplash.com/photo-1571175482081-068b3a243c77?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=800&q=80',
            'https://images.unsplash.com/photo-1532502750950-8b0fb6c52a42?auto=format&fit=crop&w=800&q=80'
        ]
    }
];

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        console.log("Starting product seeding...");

        // Start a transaction
        await pool.query('BEGIN');

        for (const prod of productsData) {
            // Find seller ID
            const userRes = await pool.query(
                "SELECT id FROM users WHERE email = $1 AND role = 'seller'",
                [prod.company_email]
            );

            if (userRes.rows.length === 0) {
                console.warn(`Warning: No seller found for email ${prod.company_email}. Skipping product ${prod.name}`);
                continue;
            }

            const seller_id = userRes.rows[0].id;

            // Calculate USD prices
            const price = Math.round((prod.seller_price / EXCHANGE_RATE) * 100) / 100;
            const original_price = Math.round((prod.seller_original_price / EXCHANGE_RATE) * 100) / 100;

            const insertQuery = `
                INSERT INTO products (
                    id, seller_id, name, description, category, condition, condition_note,
                    price, original_price, seller_currency, seller_price, seller_original_price,
                    discount, stock, images, specs, variants, escrow_fee, is_active,
                    avg_rating, review_count, sales_count, created_at, updated_at
                ) VALUES (
                    gen_random_uuid(), $1, $2, $3, $4, $5, NULL,
                    $6, $7, 'PHP', $8, $9,
                    $10, $11, $12, $13::jsonb, '[]'::jsonb, 2.50, true,
                    0, 0, 0, NOW(), NOW()
                ) RETURNING id, name;
            `;

            const res = await pool.query(insertQuery, [
                seller_id,
                prod.name,
                prod.description,
                prod.category,
                prod.condition,
                price,
                original_price,
                prod.seller_price,
                prod.seller_original_price,
                prod.discount,
                prod.stock,
                prod.images,
                JSON.stringify(prod.specs)
            ]);

            console.log(`Inserted product: "${res.rows[0].name}" (ID: ${res.rows[0].id}) for seller ID: ${seller_id}`);
        }

        await pool.query('COMMIT');
        console.log("All products seeded successfully!");
    } catch (e) {
        await pool.query('ROLLBACK');
        console.error('SEEDING_ERR:', e.message);
    } finally {
        await pool.end();
    }
})();
