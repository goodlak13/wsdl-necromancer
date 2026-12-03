import { describe, it, expect } from 'vitest';
import {
  buildEnvelope,
  parseResponse,
  getHeaders,
} from '../src/core/soap/envelope';

// ---------------------------------------------------------------------------
// buildEnvelope
// ---------------------------------------------------------------------------

describe('buildEnvelope', () => {
  it('wraps body in a SOAP 1.1 Envelope with correct namespace', () => {
    const xml = buildEnvelope('1.1', '<Add><a>1</a><b>2</b></Add>');
    expect(xml).toContain('http://schemas.xmlsoap.org/soap/envelope/');
    expect(xml).toContain('<soap:Envelope');
    expect(xml).toContain('<soap:Body>');
    expect(xml).toContain('<Add><a>1</a><b>2</b></Add>');
    expect(xml).toContain('</soap:Body>');
    expect(xml).toContain('</soap:Envelope>');
    expect(xml).toMatch(/^<\?xml version="1\.0" encoding="utf-8"\?>/);
  });

  it('wraps body in a SOAP 1.2 Envelope with correct namespace', () => {
    const xml = buildEnvelope('1.2', '<Add><a>1</a><b>2</b></Add>');
    expect(xml).toContain('http://www.w3.org/2003/05/soap-envelope');
    expect(xml).toContain('<soap12:Envelope');
    expect(xml).toContain('<soap12:Body>');
    expect(xml).toContain('<Add><a>1</a><b>2</b></Add>');
    expect(xml).toContain('</soap12:Body>');
    expect(xml).toContain('</soap12:Envelope>');
    expect(xml).toMatch(/^<\?xml version="1\.0" encoding="utf-8"\?>/);
  });

  it('accepts an optional soapAction without including it in the XML body', () => {
    const xml11 = buildEnvelope('1.1', '<Ping/>', 'urn:Ping');
    const xml12 = buildEnvelope('1.2', '<Ping/>', 'urn:Ping');
    // SOAPAction does NOT go into the envelope XML itself — it goes in HTTP headers
    expect(xml11).not.toContain('urn:Ping');
    expect(xml12).not.toContain('urn:Ping');
  });
});

// ---------------------------------------------------------------------------
// getHeaders
// ---------------------------------------------------------------------------

describe('getHeaders', () => {
  it('returns text/xml Content-Type and SOAPAction header for SOAP 1.1', () => {
    const headers = getHeaders('1.1', 'urn:AddAction');
    expect(headers['Content-Type']).toBe('text/xml; charset=utf-8');
    expect(headers['SOAPAction']).toBe('"urn:AddAction"');
  });

  it('wraps empty soapAction in quotes for SOAP 1.1', () => {
    const headers = getHeaders('1.1', '');
    expect(headers['SOAPAction']).toBe('""');
  });

  it('returns application/soap+xml with action for SOAP 1.2', () => {
    const headers = getHeaders('1.2', 'urn:AddAction');
    expect(headers['Content-Type']).toBe(
      'application/soap+xml; charset=utf-8; action="urn:AddAction"',
    );
    expect(headers['SOAPAction']).toBeUndefined();
  });

  it('omits action parameter from SOAP 1.2 Content-Type when soapAction is empty', () => {
    const headers = getHeaders('1.2', '');
    expect(headers['Content-Type']).toBe('application/soap+xml; charset=utf-8');
  });

  it('uses empty soapAction by default for SOAP 1.1', () => {
    const headers = getHeaders('1.1');
    expect(headers['SOAPAction']).toBe('""');
  });
});

// ---------------------------------------------------------------------------
// parseResponse — success (round-trip)
// ---------------------------------------------------------------------------

describe('parseResponse — success', () => {
  it('returns body for a SOAP 1.1 success response', () => {
    const bodyXml = '<AddResult>3</AddResult>';
    const xml = buildEnvelope('1.1', bodyXml);
    const result = parseResponse('1.1', xml);
    expect(result.fault).toBeUndefined();
    expect(result.body).toContain('AddResult');
    expect(result.body).toContain('3');
  });

  it('returns body for a SOAP 1.2 success response', () => {
    const bodyXml = '<AddResult>3</AddResult>';
    const xml = buildEnvelope('1.2', bodyXml);
    const result = parseResponse('1.2', xml);
    expect(result.fault).toBeUndefined();
    expect(result.body).toContain('AddResult');
    expect(result.body).toContain('3');
  });

  it('handles multi-element body content', () => {
    const bodyXml = '<GetCountryResponse><name>France</name><capital>Paris</capital></GetCountryResponse>';
    const xml = buildEnvelope('1.1', bodyXml);
    const result = parseResponse('1.1', xml);
    expect(result.fault).toBeUndefined();
    expect(result.body).toContain('GetCountryResponse');
    expect(result.body).toContain('France');
    expect(result.body).toContain('Paris');
  });
});

// ---------------------------------------------------------------------------
// parseResponse — SOAP 1.1 fault
// ---------------------------------------------------------------------------

describe('parseResponse — SOAP 1.1 fault', () => {
  const fault11 = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <soap:Fault>
      <faultcode>soap:Server</faultcode>
      <faultstring>Internal Server Error</faultstring>
      <detail>Something went wrong</detail>
    </soap:Fault>
  </soap:Body>
</soap:Envelope>`;

  it('detects a SOAP 1.1 fault and returns faultCode and faultString', () => {
    const result = parseResponse('1.1', fault11);
    expect(result.body).toBeUndefined();
    expect(result.fault).toBeDefined();
    expect(result.fault!.faultCode).toBe('soap:Server');
    expect(result.fault!.faultString).toBe('Internal Server Error');
  });

  it('extracts optional detail from SOAP 1.1 fault', () => {
    const result = parseResponse('1.1', fault11);
    expect(result.fault!.detail).toBe('Something went wrong');
  });

  it('handles SOAP 1.1 fault without detail', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <soap:Fault>
      <faultcode>soap:Client</faultcode>
      <faultstring>Bad Request</faultstring>
    </soap:Fault>
  </soap:Body>
</soap:Envelope>`;
    const result = parseResponse('1.1', xml);
    expect(result.fault!.faultCode).toBe('soap:Client');
    expect(result.fault!.faultString).toBe('Bad Request');
    expect(result.fault!.detail).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// parseResponse — SOAP 1.2 fault
// ---------------------------------------------------------------------------

describe('parseResponse — SOAP 1.2 fault', () => {
  const fault12 = `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <soap12:Fault>
      <Code><Value>soap12:Receiver</Value></Code>
      <Reason><Text>Internal Server Error</Text></Reason>
      <Detail>Something went wrong</Detail>
    </soap12:Fault>
  </soap12:Body>
</soap12:Envelope>`;

  it('detects a SOAP 1.2 fault and returns faultCode and faultString', () => {
    const result = parseResponse('1.2', fault12);
    expect(result.body).toBeUndefined();
    expect(result.fault).toBeDefined();
    expect(result.fault!.faultCode).toBe('soap12:Receiver');
    expect(result.fault!.faultString).toBe('Internal Server Error');
  });

  it('extracts optional Detail from SOAP 1.2 fault', () => {
    const result = parseResponse('1.2', fault12);
    expect(result.fault!.detail).toBe('Something went wrong');
  });

  it('handles SOAP 1.2 fault without Detail', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <soap12:Fault>
      <Code><Value>soap12:Sender</Value></Code>
      <Reason><Text>Bad input</Text></Reason>
    </soap12:Fault>
  </soap12:Body>
</soap12:Envelope>`;
    const result = parseResponse('1.2', xml);
    expect(result.fault!.faultCode).toBe('soap12:Sender');
    expect(result.fault!.faultString).toBe('Bad input');
    expect(result.fault!.detail).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// parseResponse — error cases
// ---------------------------------------------------------------------------

describe('parseResponse — malformed input', () => {
  it('returns a fault when the XML is not a SOAP Envelope', () => {
    const result = parseResponse('1.1', '<html><body>Not SOAP</body></html>');
    expect(result.fault).toBeDefined();
    expect(result.fault!.faultCode).toBe('Client');
  });

  it('returns a fault when the Envelope has no Body', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"></soap:Envelope>`;
    const result = parseResponse('1.1', xml);
    expect(result.fault).toBeDefined();
    expect(result.fault!.faultString).toContain('Body');
  });
});

// ---------------------------------------------------------------------------
// Round-trip: build then parse
// ---------------------------------------------------------------------------

describe('build + parse round-trip', () => {
  it('round-trips SOAP 1.1 — body content is preserved', () => {
    const inner = '<NumberToWords><ubiNum>42</ubiNum></NumberToWords>';
    const envelope = buildEnvelope('1.1', inner);
    const result = parseResponse('1.1', envelope);
    expect(result.fault).toBeUndefined();
    expect(result.body).toContain('NumberToWords');
    expect(result.body).toContain('42');
  });

  it('round-trips SOAP 1.2 — body content is preserved', () => {
    const inner = '<NumberToWords><ubiNum>42</ubiNum></NumberToWords>';
    const envelope = buildEnvelope('1.2', inner);
    const result = parseResponse('1.2', envelope);
    expect(result.fault).toBeUndefined();
    expect(result.body).toContain('NumberToWords');
    expect(result.body).toContain('42');
  });
});
