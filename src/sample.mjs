// A deliberately broken fixture. It is sample data, not live data: the UI says
// so wherever it appears. The repairs below are the only ones the prototype
// performs, and only the first is currently safe.
export const SAMPLE_NAME = 'Sample: service appointment form';

export const SAMPLE = `<form action="/appointments" method="post">
  <h1>Book a service appointment</h1>
  <p>All fields marked required must be completed.</p>

  <label>Email address</label>
  <input id="email" type="email" name="email" autocomplete="email" required>

  <label for="full-name">Full name</label>
  <input id="full-name" type="text" name="fullname" autocomplete="name" placeholder="e.g. Asha Rao" required>

  <label for="phone">Phone number</label>
  <input id="phone" type="tel" name="phone" autocomplete="tel">
  <input id="phone" type="tel" name="phone-alt">

  <p id="visit-question">How would you like to meet?</p>
  <input id="visit-person" type="radio" name="visit" value="in-person">
  <label for="visit-person">In person</label>
  <input id="visit-phone" type="radio" name="visit" value="phone">
  <label for="visit-phone">Phone call</label>

  <label for="date">Appointment date</label>
  <input id="date" type="date" name="date" aria-describedby="date-hint">
  <p id="date-hint">Weekdays only.</p>

  <input id="notes" type="text" name="notes" placeholder="Anything we should know?">

  <input type="checkbox" name="consent">
  <p id="consent-error" role="alert">You must agree before continuing.</p>

  <button>Request appointment</button>
</form>`;

export const VALID_SAMPLE = `<form action="/request" method="post">
  <label for="full-name">Full name</label>
  <input id="full-name" type="text" name="fullName" autocomplete="name" required>

  <fieldset>
    <legend>Contact method</legend>
    <input id="contact-email" type="radio" name="contact" value="email">
    <label for="contact-email">Email</label>
    <input id="contact-phone" type="radio" name="contact" value="phone">
    <label for="contact-phone">Phone</label>
  </fieldset>

  <label for="notes">Notes</label>
  <textarea id="notes" name="notes"></textarea>

  <button type="submit">Send request</button>
</form>`;
