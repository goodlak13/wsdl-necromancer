/**
 * apigee/policies.ts — XML generators for each Apigee policy type.
 *
 * Requirements: 5.1–5.4
 *
 * Policy name prefixes follow integration-standards.md:
 *   EV- ExtractVariables
 *   AM- AssignMessage
 *   XJ- XMLToJSON
 *   JS- JavaScript
 *   RF- RaiseFault
 *   SA- SpikeArrest
 */

import type { OperationIR, SchemaNode, ServiceIR } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Collect all flat (non-object, non-array) properties for simple EV patterns.
 *  Returns property names one level deep only. */
function getFlatProps(node: SchemaNode): string[] {
  if (node.kind !== "object") return [];
  return node.properties
    .filter(
      (p) =>
        p.schema.kind === "primitive" ||
        p.schema.kind === "unsupported",
    )
    .map((p) => p.name);
}

/** Returns true if the schema has object/array children (needs JS builder). */
function hasDeepNesting(node: SchemaNode): boolean {
  if (node.kind !== "object") return false;
  return node.properties.some(
    (p) => p.schema.kind === "object" || p.schema.kind === "array",
  );
}

/** Build the SOAP envelope body XML template for an operation's input. */
function buildEnvelopeTemplate(
  op: OperationIR,
  ir: ServiceIR,
): string {
  const ns = op.input.namespace;
  const elem = op.input.name;
  const schema = op.input.schema;

  // Build child element substitutions
  let children = "";
  if (schema.kind === "object") {
    for (const prop of schema.properties) {
      if (prop.attribute) continue; // skip XML attributes
      if (
        prop.schema.kind === "primitive" ||
        prop.schema.kind === "unsupported"
      ) {
        // flat field — resolved from EV
        children += `\n          <${prop.name}>{request.content.${prop.name}}</${prop.name}>`;
      } else if (prop.schema.kind === "object") {
        // one-level nested — inline a simple placeholder comment
        children += `\n          <${prop.name}>{request.content.${prop.name}}</${prop.name}>`;
      } else if (prop.schema.kind === "array") {
        // arrays: use the first item pattern as a note; JS-Build handles real arrays
        children += `\n          <!-- array field ${prop.name}: use JS-Build-${op.name} for arrays -->`;
      }
    }
  }

  const isSoap12 = ir.soapVersion === "1.2";
  const envNs = isSoap12
    ? "http://www.w3.org/2003/05/soap-envelope"
    : "http://schemas.xmlsoap.org/soap/envelope/";
  const envPrefix = "soapenv";

  return `<${envPrefix}:Envelope xmlns:${envPrefix}="${envNs}" xmlns:tns="${ns}">
      <${envPrefix}:Header/>
      <${envPrefix}:Body>
        <tns:${elem}>${children}
        </tns:${elem}>
      </${envPrefix}:Body>
    </${envPrefix}:Envelope>`;
}

// ---------------------------------------------------------------------------
// Policy generators
// ---------------------------------------------------------------------------

/**
 * EV-<Op>.xml — ExtractVariables: extracts JSON body fields from the request.
 * Uses JSONPayload path expressions.
 */
export function makeExtractVariables(op: OperationIR): string {
  const schema = op.input.schema;
  const flatProps = getFlatProps(schema);

  let extractions = "";
  for (const name of flatProps) {
    extractions += `
    <Variable name="request.content.${name}" type="String">
      <JSONPath>$.${name}</JSONPath>
    </Variable>`;
  }

  // If schema is non-object or deeply nested, extract the whole body as a variable
  if (schema.kind !== "object" || hasDeepNesting(schema)) {
    // For deep nesting we still extract flat fields; JS-Build handles the rest.
    // Also capture any nested object fields as strings.
    if (schema.kind === "object") {
      for (const prop of schema.properties.filter(
        (p) => p.schema.kind === "object" || p.schema.kind === "array",
      )) {
        extractions += `
    <Variable name="request.content.${prop.name}" type="String">
      <JSONPath>$.${prop.name}</JSONPath>
    </Variable>`;
      }
    }
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<ExtractVariables name="EV-${op.name}" async="false" continueOnError="false" enabled="true">
  <DisplayName>EV-${op.name}</DisplayName>
  <JSONPayload>
    <Variable name="request.content" type="String">
      <JSONPath>$</JSONPath>
    </Variable>${extractions}
  </JSONPayload>
  <Source clearPayload="false">request</Source>
</ExtractVariables>`;
}

/**
 * AM-<Op>-Envelope.xml — AssignMessage: sets the SOAP envelope as the request body,
 * sets the SOAPAction header, and sets the correct Content-Type.
 */
export function makeAssignMessage(op: OperationIR, ir: ServiceIR): string {
  const isSoap12 = ir.soapVersion === "1.2";
  const contentType = isSoap12
    ? `application/soap+xml; charset=utf-8; action="${op.soapAction}"`
    : "text/xml; charset=utf-8";

  const envelope = buildEnvelopeTemplate(op, ir);

  const soapActionHeader = isSoap12
    ? "" // SOAPAction is encoded in Content-Type for SOAP 1.2
    : `
      <Header name="SOAPAction">${op.soapAction}</Header>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<AssignMessage name="AM-${op.name}-Envelope" async="false" continueOnError="false" enabled="true">
  <DisplayName>AM-${op.name}-Envelope</DisplayName>
  <AssignTo createNew="false" transport="http" type="request"/>
  <Set>
    <Headers>
      <Header name="Content-Type">${contentType}</Header>${soapActionHeader}
    </Headers>
    <Payload contentType="${contentType}"><![CDATA[${envelope}]]></Payload>
    <Verb>POST</Verb>
  </Set>
</AssignMessage>`;
}

/**
 * XJ-Response.xml — XMLToJSON: converts the SOAP XML response to JSON.
 * Applied to the response flow.
 */
export function makeXmlToJson(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<XMLToJSON name="XJ-Response" async="false" continueOnError="false" enabled="true">
  <DisplayName>XJ-Response</DisplayName>
  <Options>
    <RecognizeBoolean>true</RecognizeBoolean>
    <RecognizeNumber>true</RecognizeNumber>
    <NullValue>NULL</NullValue>
    <NamespaceSeparator>#</NamespaceSeparator>
    <DefaultNamespaceNodeName>#default</DefaultNamespaceNodeName>
    <NamespaceBlockName>#namespaces</NamespaceBlockName>
  </Options>
  <OutputVariable>response</OutputVariable>
  <Source>response</Source>
</XMLToJSON>`;
}

/**
 * JS-Unwrap.xml — JavaScript policy that runs unwrap.js to strip the
 * Envelope/Body wrapper and set the response to the inner content.
 */
export function makeJsUnwrap(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Javascript name="JS-Unwrap" async="false" continueOnError="false" enabled="true" timeLimit="200">
  <DisplayName>JS-Unwrap</DisplayName>
  <ResourceURL>jsc://unwrap.js</ResourceURL>
</Javascript>`;
}

/**
 * RF-SoapFault.xml — RaiseFault: returns an HTTP error when a SOAP fault is detected.
 * Maps SOAP 1.1 Client → 400, Server → 502; unknown → 502.
 */
export function makeRaiseFault(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<RaiseFault name="RF-SoapFault" async="false" continueOnError="false" enabled="true">
  <DisplayName>RF-SoapFault</DisplayName>
  <FaultResponse>
    <Set>
      <StatusCode>{soapFaultHttpStatus}</StatusCode>
      <ReasonPhrase>{soapFaultCode}</ReasonPhrase>
      <Headers>
        <Header name="Content-Type">application/json</Header>
      </Headers>
      <Payload contentType="application/json"><![CDATA[{"error":{"code":"SOAP_FAULT","faultCode":"{soapFaultCode}","faultString":"{soapFaultString}","detail":"{soapFaultDetail}"}}]]></Payload>
    </Set>
  </FaultResponse>
  <IgnoreUnresolvedVariables>true</IgnoreUnresolvedVariables>
</RaiseFault>`;
}

/**
 * SA-SpikeArrest.xml — SpikeArrest policy applied in the proxy PreFlow.
 * Defaults to 30 requests per minute; operators can tune this per environment.
 */
export function makeSpikeArrest(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<SpikeArrest name="SA-SpikeArrest" async="false" continueOnError="false" enabled="true">
  <DisplayName>SA-SpikeArrest</DisplayName>
  <Rate>30pm</Rate>
  <UseEffectiveCount>true</UseEffectiveCount>
</SpikeArrest>`;
}

/**
 * JS-Build-<Op>.xml — JavaScript policy for operations with deep nesting or arrays.
 * Delegates full envelope construction to a generated JS resource.
 */
export function makeJsBuild(op: OperationIR): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Javascript name="JS-Build-${op.name}" async="false" continueOnError="false" enabled="true" timeLimit="200">
  <DisplayName>JS-Build-${op.name}</DisplayName>
  <ResourceURL>jsc://build-${op.name.toLowerCase()}.js</ResourceURL>
</Javascript>`;
}

/** Returns true if this operation needs a JS-Build policy (deep nesting). */
export function needsJsBuild(op: OperationIR): boolean {
  return hasDeepNesting(op.input.schema);
}
