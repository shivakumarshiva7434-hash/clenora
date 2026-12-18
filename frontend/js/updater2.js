const fs = require('fs');

const file = 'frontend/js/common.js';
let content = fs.readFileSync(file, 'utf8');

const postEventListStr = `
window.HKP.postEventHousekeepingServicesList = [
  { id: 'peh-1', name: 'Party Cleanup', title: 'Party Cleanup', description: 'Professional cleanup after birthday parties, house parties, and private celebrations.', image: 'images/post-event-housekeeping.jpg', hasEventType: true },
  { id: 'peh-2', name: 'Wedding & Reception Cleanup', title: 'Wedding & Reception Cleanup', description: 'Post-function cleaning and organization for homes, halls, and reception spaces.', image: 'images/post-event-housekeeping.jpg', hasEventType: true },
  { id: 'peh-3', name: 'Office Event Cleanup', title: 'Office Event Cleanup', description: 'Professional cleanup after meetings, office parties, corporate events, and gatherings.', image: 'images/post-event-housekeeping.jpg', hasEventType: true },
  { id: 'peh-4', name: 'Festival Cleanup', title: 'Festival Cleanup', description: 'Restore your home or event space after festivals and celebrations.', image: 'images/post-event-housekeeping.jpg', hasEventType: true },
  { id: 'peh-5', name: 'Food & Beverage Area Cleanup', title: 'Food & Beverage Area Cleanup', description: 'Clean and organize areas used for food preparation, serving, and refreshments after an event.', image: 'images/post-event-housekeeping.jpg', hasEventType: true },
  { id: 'peh-6', name: 'Furniture Rearrangement', title: 'Furniture Rearrangement', description: 'Restore tables, chairs, and movable furniture to an organized arrangement after your event.', image: 'images/post-event-housekeeping.jpg', hasEventType: true },
  { id: 'peh-7', name: 'Waste Collection & Disposal', title: 'Waste Collection & Disposal', description: 'Collect and organize general event waste after your celebration or function.', image: 'images/post-event-housekeeping.jpg', hasEventType: true },
  { id: 'peh-8', name: 'Final Home/Space Reset', title: 'Final Home/Space Reset', description: 'Bring your event space back to a clean, neat, and organized condition.', image: 'images/post-event-housekeeping.jpg', hasEventType: true }
];
`;

content = content.replace(/window\.HKP\.openBookingModal = function/, postEventListStr + '\nwindow.HKP.openBookingModal = function');

// Add mapping logic to openBookingModal
content = content.replace(
  /} else if \(isHousekeepingSub\) {/,
  `} else if (window.HKP.postEventHousekeepingServicesList && window.HKP.postEventHousekeepingServicesList.find(peh => peh.title === targetServiceOptions.serviceOption || peh.name === targetServiceOptions.serviceOption)) {
        mainServiceStr = targetServiceOptions.mainService;
        subServiceStr = targetServiceOptions.subService;
        serviceOptionStr = targetServiceOptions.serviceOption;
        hasEventType = !!targetServiceOptions.hasEventType;
      } else if (isHousekeepingSub) {`
);

fs.writeFileSync(file, content, 'utf8');

const htmlFile = 'frontend/housekeeping-services.html';
let htmlContent = fs.readFileSync(htmlFile, 'utf8');
htmlContent = htmlContent.replace(/<button type=\"button\" class=\"btn btn-primary\" id=\"book-selected-btn\".*?<\/button>/s, `<button type=\"button\" class=\"btn btn-primary\" id=\"explore-selected-btn\" disabled style=\"padding: 14px 28px; font-size: 1rem; opacity: 0.6; cursor: not-allowed;\">\n          Explore Services <span>→</span>\n        </button>`);
htmlContent = htmlContent.replace(/const bookBtn = document\.getElementById\('book-selected-btn'\);/g, `const bookBtn = document.getElementById('explore-selected-btn');`);
htmlContent = htmlContent.replace(/window\.HKP\.openBookingModal\(bookingPayload\);/g, `window.location.href = 'post-event-housekeeping-services.html';`);
fs.writeFileSync(htmlFile, htmlContent, 'utf8');

console.log('common.js and housekeeping-services.html updated!');
