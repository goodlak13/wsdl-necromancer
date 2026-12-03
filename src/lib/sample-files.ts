/**
 * Shared mapping from sample name → fixture WSDL filename.
 * Used by /api/apigee and /api/invoke.
 */

export const SAMPLE_FILES: Record<string, string> = {
  calculator: "Calculator.wsdl",
  countryinfo: "CountryInfoService.wsdl",
  numberconversion: "NumberConversion.wsdl",
};
