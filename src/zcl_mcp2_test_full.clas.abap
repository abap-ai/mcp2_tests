"! <p class="shorttext synchronized">MCP2 full-capability test server</p>
"! Tools, resources, prompts, and completions for integration tests.
CLASS zcl_mcp2_test_full DEFINITION
  PUBLIC
  INHERITING FROM zcl_mcp2_tool_server_base FINAL
  CREATE PUBLIC.

  PUBLIC SECTION.
    METHODS zif_mcp2_server~get_name             REDEFINITION.
    METHODS zif_mcp2_server~get_version          REDEFINITION.
    METHODS zif_mcp2_server~get_instructions     REDEFINITION.
    METHODS zif_mcp2_server~get_title            REDEFINITION.
    METHODS zif_mcp2_server~get_description      REDEFINITION.
    METHODS zif_mcp2_server~get_website_url      REDEFINITION.
    METHODS zif_mcp2_server~get_icons            REDEFINITION.
    METHODS zif_mcp2_server~get_discover_cache   REDEFINITION.
    METHODS zif_mcp2_server~supports_resources   REDEFINITION.
    METHODS zif_mcp2_server~supports_prompts     REDEFINITION.
    METHODS zif_mcp2_server~supports_completions REDEFINITION.
    METHODS zif_mcp2_server~supports_tasks       REDEFINITION.
    METHODS zif_mcp2_server~tasks_update         REDEFINITION.
    METHODS zif_mcp2_server~tools_list           REDEFINITION.
    METHODS zif_mcp2_server~resources_list       REDEFINITION.
    METHODS zif_mcp2_server~resources_read       REDEFINITION.
    METHODS zif_mcp2_server~resources_tmpls_list REDEFINITION.
    METHODS zif_mcp2_server~prompts_list         REDEFINITION.
    METHODS zif_mcp2_server~prompts_get          REDEFINITION.
    METHODS zif_mcp2_server~completions_complete REDEFINITION.

  PROTECTED SECTION.
    METHODS define_tools REDEFINITION.
    METHODS call_tool REDEFINITION.

  PRIVATE SECTION.
    METHODS build_echo_schema
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING   zcx_mcp2_ajson_error.

    METHODS build_structured_output_schema
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING   zcx_mcp2_ajson_error.

    METHODS build_typed_args_schema
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING   zcx_mcp2_ajson_error.

    METHODS build_dup_hdr_schema
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING   zcx_mcp2_ajson_error.

ENDCLASS.


CLASS zcl_mcp2_test_full IMPLEMENTATION.
  METHOD zif_mcp2_server~get_name.
    result = `mcp2-test-full` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_version.
    result = `1.0.0` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_instructions.
    result = `Full-capability MCP2 test server for integration tests.` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_title.
    result = `MCP2 Full Test Server` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_description.
    result = `Exercises every SDK entry point end-to-end.` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_website_url.
    result = `https://example.com/mcp2` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_icons.
    result = VALUE #( ( src       = `https://example.com/mcp2/icon.png`
                        mime_type = `image/png`
                        sizes     = VALUE #( ( `48x48` ) ( `96x96` ) )
                        theme     = zif_mcp2_const=>icon_themes-light )
                      ( src   = `https://example.com/mcp2/icon-dark.svg`
                        theme = zif_mcp2_const=>icon_themes-dark ) ) ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_discover_cache.
    result-ttl_ms      = 3600000.
    result-cache_scope = zif_mcp2_const=>cache_scopes-public.
  ENDMETHOD.

  METHOD zif_mcp2_server~supports_resources.
    result = abap_true.
  ENDMETHOD.

  METHOD zif_mcp2_server~supports_prompts.
    result = abap_true.
  ENDMETHOD.

  METHOD zif_mcp2_server~supports_completions.
    result = abap_true.
  ENDMETHOD.

  METHOD zif_mcp2_server~supports_tasks.
    result = abap_true.
  ENDMETHOD.

  METHOD zif_mcp2_server~tools_list.
    " Second page: reached only via the nextCursor from the first page.
    IF request->has_cursor( ) = abap_true.
      IF request->get_cursor( ) <> `page2` ##NO_TEXT.
        zcx_mcp2_error=>raise_invalid_params(
          |Unknown cursor: { request->get_cursor( ) }| ) ##NO_TEXT.
      ENDIF.
      DATA page2 TYPE REF TO zcl_mcp2_resp_list_tools.
      page2 = NEW zcl_mcp2_resp_list_tools( ).
      page2->add_tool( VALUE #( name        = `page2_marker`
                                title       = `Page 2 Marker`
                                description = `Only reachable through cursor pagination.` ) ) ##NO_TEXT.
      result = page2.
      RETURN.
    ENDIF.

    DATA response TYPE REF TO zcl_mcp2_resp_list_tools.
    response = NEW zcl_mcp2_resp_list_tools( ).
    LOOP AT define_tools( ) INTO DATA(tool).
      " dup_hdr is a deliberately malformed, directly-addressable negative
      " fixture. It must never pollute the conformant advertised catalog.
      IF tool-name <> `dup_hdr` ##NO_TEXT.
        response->add_tool( tool ).
      ENDIF.
    ENDLOOP.

    " First page ends here; page2_marker lives behind the cursor.
    response->set_next_cursor( `page2` ) ##NO_TEXT.
    result = response.
  ENDMETHOD.

  METHOD define_tools.
    DATA structured_schema TYPE REF TO zif_mcp2_ajson.
    structured_schema = build_structured_output_schema( ).

    result = VALUE #(
      ( name         = `echo`
        title        = `Echo`
        description  = `Echoes the message argument back.`
        input_schema = build_echo_schema( )
        icons        = VALUE #( ( src       = `https://example.com/mcp2/echo.png`
                                  mime_type = `image/png`
                                  sizes     = VALUE #( ( `32x32` ) ) ) ) )
      ( name        = `error_test`
        title       = `Error Test`
        description = `Always returns an isError=true result.` )
      ( name          = `structured_output`
        title         = `Structured Output`
        description   = `Returns a fixed structured JSON payload.`
        output_schema = structured_schema )
      ( name        = `task_completed`
        title       = `Task Completed`
        description = `Creates a task and immediately completes it.` )
      ( name        = `task_working`
        title       = `Task Working`
        description = `Creates a task and leaves it in working state.` )
      ( name        = `task_fail`
        title       = `Task Fail`
        description = `Creates a task and immediately fails it.` )
      ( name        = `task_error_result`
        title       = `Task Tool Error Result`
        description = `Completes a task with a CallToolResult-shaped isError result.` )
      ( name        = `task_input_req`
        title       = `Task Input Required`
        description = `Creates a task and moves it to input_required state.` )
      ( name        = `mrtr_test`
        title       = `MRTR Test`
        description = `Returns input_required with sampling/createMessage to test framework capability enforcement.` )
      ( name        = `url_elicit`
        title       = `URL Elicitation`
        description = `Returns a URL-mode elicitation input request when the client declares elicitation.url.` )
      ( name        = `url_elicit_ungated`
        title       = `URL Elicitation Ungated`
        description = `Returns URL-mode elicitation without handler-side gating to test dispatcher capability enforcement.` )
      ( name        = `meta_echo`
        title       = `Meta Echo`
        description = `Echoes the request _meta logLevel and trace context.` )
      ( name        = `content_blocks`
        title       = `Content Blocks`
        description = `Returns every typed content-block kind: annotated text, resource_link, embedded text and blob resources.` )
      ( name         = `typed_args`
        title        = `Typed Arguments`
        description  = `Echoes string/integer/boolean arguments read via bind_arguments and typed getters.`
        input_schema = build_typed_args_schema( ) )
      ( name         = `dup_hdr`
        title        = `Duplicate Header`
        description  = `Schema with case-insensitively duplicated x-mcp-header suffixes - calls must be rejected.`
        input_schema = build_dup_hdr_schema( ) )
      ( name        = `task_with_ttl`
        title       = `Task With TTL`
        description = `Creates a task with an explicit row TTL.` )
      ( name         = `task_gated`
        title        = `Task Gated`
        description  = `Starts a task only when the client can take one (era-aware ` &&
                       `client_supports_tasks); otherwise answers synchronously.`
        task_support = zif_mcp2_const=>task_support-optional ) ) ##NO_TEXT.
  ENDMETHOD.

  METHOD call_tool.
    CASE request->get_name( ).
      WHEN `echo` ##NO_TEXT.
        DATA(message) = request->get_arg_string_or( name          = `message`
                                                    default_value = `Hello from mcp2-test-full` ) ##NO_TEXT.
        result = zcl_mcp2_resp_call_tool=>text( message ).

      WHEN `error_test` ##NO_TEXT.
        result = zcl_mcp2_resp_call_tool=>error_text( `deliberate error` ) ##NO_TEXT.

      WHEN `structured_output` ##NO_TEXT.
        " Build structuredContent straight from ABAP data - no manual JSON.
        DATA: BEGIN OF structured_payload,
                value TYPE i,
                label TYPE string,
              END OF structured_payload.
        structured_payload-value = 42.
        structured_payload-label = `test` ##NO_TEXT.
        result = zcl_mcp2_resp_call_tool=>structured_data( structured_payload ).

      WHEN `task_completed` ##NO_TEXT.
        DATA(tc) = start_task( poll_ms = 500 ).
        result = tc-result.
        DATA tc_payload TYPE REF TO zcl_mcp2_resp_task_payload.
        tc_payload = NEW zcl_mcp2_resp_task_payload( ).
        tc_payload->add_text( `task completed successfully` ) ##NO_TEXT.
        zcl_mcp2_tasks=>complete( task_id = tc-task_id result = tc_payload ).

      WHEN `task_working` ##NO_TEXT.
        result = start_task( poll_ms = 500 )-result.

      WHEN `task_fail` ##NO_TEXT.
        DATA(tf) = start_task( poll_ms = 500 ).
        result = tf-result.
        " Custom error code: surfaced by tasks/get instead of a generic -32603.
        zcl_mcp2_tasks=>fail( task_id = tf-task_id
                              message = `deliberate task failure`
                              code    = -32011 ) ##NO_TEXT.

      WHEN `task_error_result` ##NO_TEXT.
        DATA(ter) = start_task( poll_ms = 500 ).
        result = ter-result.
        DATA ter_payload TYPE REF TO zcl_mcp2_resp_task_payload.
        ter_payload = NEW zcl_mcp2_resp_task_payload( ).
        ter_payload->add_text( `deliberate tool-level task error` ) ##NO_TEXT.
        ter_payload->set_is_error( abap_true ).
        zcl_mcp2_tasks=>complete( task_id = ter-task_id result = ter_payload ).

      WHEN `typed_args` ##NO_TEXT.
        " End-to-end proof of bind_arguments plus the typed getters.
        DATA: BEGIN OF ta_args,
                label TYPE string,
                count TYPE i,
                flag  TYPE abap_bool,
              END OF ta_args.
        request->bind_arguments( CHANGING target = ta_args ).
        DATA(ta_count)  = request->get_arg_integer( `count` ) ##NO_TEXT.
        DATA(ta_flag)   = request->get_arg_boolean( `flag` ) ##NO_TEXT.
        result = zcl_mcp2_resp_call_tool=>text(
          |label={ ta_args-label };count={ ta_args-count };flag={ ta_args-flag }| &&
          |;getter_count={ ta_count };getter_flag={ ta_flag }| ) ##NO_TEXT.

      WHEN `dup_hdr` ##NO_TEXT.
        " Unreachable over HTTP: the duplicate x-mcp-header suffixes in the
        " schema make the dispatcher reject the call with -32602 first.
        result = zcl_mcp2_resp_call_tool=>text(
          `should not be reachable via HTTP` ) ##NO_TEXT.

      WHEN `task_with_ttl` ##NO_TEXT.
        result = start_task( poll_ms = 750
                             ttl_s   = 120 )-result.

      WHEN `task_gated` ##NO_TEXT.
        " Era-aware gating: modern needs the declared tasks extension, legacy
        " needs the per-request params.task opt-in. Fall back synchronously.
        IF client_supports_tasks( ) = abap_false.
          result = zcl_mcp2_resp_call_tool=>text(
            `completed synchronously (no task capability)` ) ##NO_TEXT.
        ELSE.
          DATA(tg) = start_task( poll_ms = 500 ).
          result = tg-result.
          DATA tg_payload TYPE REF TO zcl_mcp2_resp_task_payload.
          tg_payload = NEW zcl_mcp2_resp_task_payload( ).
          tg_payload->add_text( `gated task completed` ) ##NO_TEXT.
          zcl_mcp2_tasks=>complete( task_id = tg-task_id result = tg_payload ).
        ENDIF.

      WHEN `task_input_req` ##NO_TEXT.
        DATA(tir) = start_task( poll_ms = 500 ).
        result = tir-result.
        DATA tir_schema TYPE REF TO zcl_mcp2_elicit_schema.
        tir_schema = NEW zcl_mcp2_elicit_schema( ).
        tir_schema->add_boolean( name     = `confirmed`
                                 title    = `Confirmed`
                                 required = abap_true ) ##NO_TEXT.
        DATA tir_input TYPE REF TO zcl_mcp2_input_elicitation.
        tir_input = NEW zcl_mcp2_input_elicitation( ).
        tir_input->set_form( message          = `Please confirm`
                             requested_schema = tir_schema ) ##NO_TEXT.
        zcl_mcp2_tasks=>request_input( task_id     = tir-task_id
                                       request_key = `confirm`
                                       input       = tir_input ) ##NO_TEXT.

      WHEN `meta_echo` ##NO_TEXT.
        " Typed _meta helpers - no TAB-escaped ajson paths in user code.
        result = zcl_mcp2_resp_call_tool=>text(
          |level={ get_log_level( ) };trace={ get_traceparent( ) };state={ get_tracestate( ) }| ) ##NO_TEXT.

      WHEN `content_blocks` ##NO_TEXT.
        " Every typed content-block kind, all built without raw JSON.
        DATA cb_resp TYPE REF TO zcl_mcp2_resp_call_tool.
        cb_resp = NEW zcl_mcp2_resp_call_tool( ).
        cb_resp->add_text( text        = `annotated`
                           annotations = VALUE #( audience_user      = abap_true
                                                  audience_assistant = abap_true
                                                  priority           = '0.5'
                                                  priority_set       = abap_true
                                                  last_modified      = `2026-07-01T08:00:00Z` ) ) ##NO_TEXT.
        cb_resp->add_resource_link( VALUE #( uri         = `mcp2://test/text`
                                             name        = `text-resource`
                                             title       = `Text Resource`
                                             description = `Linked plain-text test resource`
                                             mime_type   = `text/plain`
                                             size        = 25
                                             size_set    = abap_true ) ) ##NO_TEXT.
        cb_resp->add_resource( VALUE #( uri       = `mcp2://test/text`
                                        text      = `embedded text contents`
                                        mime_type = `text/plain` ) ) ##NO_TEXT.
        cb_resp->add_resource( resource    = VALUE #( uri       = `mcp2://test/blob`
                                                      blob      = `aGVsbG8gYmxvYg==`
                                                      mime_type = `application/octet-stream` )
                               annotations = VALUE #( audience_assistant = abap_true ) ) ##NO_TEXT.
        result = cb_resp.

      WHEN `mrtr_test` ##NO_TEXT.
        " Typed sampling builder fed through the uniform add_request entry point.
        DATA sampling TYPE REF TO zcl_mcp2_input_sampling.
        sampling = NEW zcl_mcp2_input_sampling( ).
        sampling->set_max_tokens( 256 )->add_user_text( `Summarize the request.` ) ##NO_TEXT.
        DATA mrtr_response TYPE REF TO zcl_mcp2_resp_input_req.
        mrtr_response = NEW zcl_mcp2_resp_input_req( ).
        mrtr_response->set_request_state( `mrtr-state-1` ).
        mrtr_response->add_request( request_key = `sample`
                                    input       = sampling ).
        result = mrtr_response.

      WHEN `url_elicit` ##NO_TEXT.
        " Retry after the out-of-band interaction: the client echoes requestState.
        IF request->is_retry( ) = abap_true.
          result = zcl_mcp2_resp_call_tool=>text(
            |URL flow finished. State: { request->get_request_state( ) }| ) ##NO_TEXT.
          RETURN.
        ENDIF.
        DATA ue_input TYPE REF TO zcl_mcp2_input_elicitation.
        ue_input = NEW zcl_mcp2_input_elicitation( ).
        ue_input->set_url( message = `Authorize in the browser`
                           url     = `https://example.com/authorize` ) ##NO_TEXT.
        " URL mode is never implicit - can_request_input checks elicitation.url.
        IF can_request_input( ue_input ) = abap_false.
          result = zcl_mcp2_resp_call_tool=>text(
            `url_elicit requires a client with elicitation.url support.` ) ##NO_TEXT.
          RETURN.
        ENDIF.
        result = input_required( request_key   = `auth`
                                 input         = ue_input
                                 request_state = `url-elicit-state-1` ).

      WHEN `url_elicit_ungated` ##NO_TEXT.
        DATA ueu_input TYPE REF TO zcl_mcp2_input_elicitation.
        ueu_input = NEW zcl_mcp2_input_elicitation( ).
        ueu_input->set_url( message = `Authorize in the browser`
                            url     = `https://example.com/authorize` ) ##NO_TEXT.
        DATA ueu_resp TYPE REF TO zcl_mcp2_resp_input_req.
        ueu_resp = NEW zcl_mcp2_resp_input_req( ).
        ueu_resp->set_request_state( `url-elicit-ungated-state-1` ).
        ueu_resp->add_request( request_key = `auth`
                               input       = ueu_input ).
        result = ueu_resp.

    ENDCASE.
  ENDMETHOD.

  METHOD zif_mcp2_server~resources_list.
    IF request->has_cursor( ) = abap_true.
      IF request->get_cursor( ) <> `resources-page2` ##NO_TEXT.
        zcx_mcp2_error=>raise_invalid_params(
          |Unknown cursor: { request->get_cursor( ) }| ) ##NO_TEXT.
      ENDIF.
      DATA resource_page2 TYPE REF TO zcl_mcp2_resp_list_resources.
      resource_page2 = NEW zcl_mcp2_resp_list_resources( ).
      resource_page2->add_resource( VALUE #( uri       = `mcp2://test/page2`
                                             name      = `page2`
                                             mime_type = `text/plain` ) ) ##NO_TEXT.
      result = resource_page2.
      RETURN.
    ENDIF.
    DATA response TYPE REF TO zcl_mcp2_resp_list_resources.
    response = NEW zcl_mcp2_resp_list_resources( ).
    response->add_resource( VALUE #( uri         = `mcp2://test/text`
                                     name        = `text`
                                     title       = `Text Resource`
                                     description = `A plain text resource`
                                     mime_type   = `text/plain` ) ) ##NO_TEXT.
    response->add_resource( VALUE #( uri         = `mcp2://test/json`
                                     name        = `json`
                                     title       = `JSON Resource`
                                     description = `A JSON resource`
                                     mime_type   = `application/json` ) ) ##NO_TEXT.
    response->add_resource( VALUE #( uri         = `mcp2://test/mrtr-cache`
                                     name        = `mrtr-cache`
                                     description = `MRTR retry cache-safety fixture`
                                     mime_type   = `text/plain` ) ) ##NO_TEXT.
    response->set_next_cursor( `resources-page2` ) ##NO_TEXT.
    result = response.
  ENDMETHOD.

  METHOD zif_mcp2_server~resources_read.
    DATA response TYPE REF TO zcl_mcp2_resp_read_resource.
    response = NEW zcl_mcp2_resp_read_resource( ).

    CASE request->get_uri( ).
      WHEN `mcp2://test/text` ##NO_TEXT.
        response->add_text_content( uri       = request->get_uri( )
                                    text      = `Hello from MCP2 test server.`
                                    mime_type = `text/plain` ) ##NO_TEXT.
      WHEN `mcp2://test/json` ##NO_TEXT.
        response->add_text_content( uri       = request->get_uri( )
                                    text      = `{"key":"value"}`
                                    mime_type = `application/json` ) ##NO_TEXT.
      WHEN `mcp2://test/mrtr-cache` ##NO_TEXT.
        IF request->is_retry( ) = abap_true.
          response->add_text_content( uri       = request->get_uri( )
                                      text      = `continued after input`
                                      mime_type = `text/plain` ) ##NO_TEXT.
          " Deliberately unsafe application hint: the dispatcher must force
          " retry responses to ttlMs=0/private regardless of this value.
          response->set_cache( ttl_ms      = 3600000
                               cache_scope = zif_mcp2_const=>cache_scopes-public ).
        ELSE.
          DATA rr_schema TYPE REF TO zcl_mcp2_elicit_schema.
          rr_schema = NEW zcl_mcp2_elicit_schema( ).
          rr_schema->add_boolean( name     = `confirmed`
                                  title    = `Confirmed`
                                  required = abap_true ) ##NO_TEXT.
          DATA rr_input TYPE REF TO zcl_mcp2_input_elicitation.
          rr_input = NEW zcl_mcp2_input_elicitation( ).
          rr_input->set_form( message          = `Confirm resource read`
                              requested_schema = rr_schema ) ##NO_TEXT.
          DATA rr_required TYPE REF TO zcl_mcp2_resp_input_req.
          rr_required = NEW zcl_mcp2_resp_input_req( ).
          rr_required->set_request_state( `resource-state-1`
                )->add_request( request_key = `confirm`
                                input       = rr_input ) ##NO_TEXT.
          result = rr_required.
          RETURN.
        ENDIF.
      WHEN OTHERS.
        DATA(uri_val) = request->get_uri( ).
        IF uri_val CP `mcp2://test/*` ##NO_TEXT.
          DATA(rname) = REPLACE( val = uri_val sub = `mcp2://test/` with = `` ).
          response->add_text_content( uri       = uri_val
                                       text      = rname
                                       mime_type = `text/plain` ) ##NO_TEXT.
        ELSE.
          " The dispatcher applies the era-specific wire code: legacy keeps
          " ResourceNotFound (-32002), modern maps it to InvalidParams (-32602).
          zcx_mcp2_error=>raise_resource_not_found( uri_val ).
        ENDIF.
    ENDCASE.

    result = response.
  ENDMETHOD.

  METHOD zif_mcp2_server~resources_tmpls_list.
    IF request->has_cursor( ) = abap_true.
      IF request->get_cursor( ) <> `templates-page2` ##NO_TEXT.
        zcx_mcp2_error=>raise_invalid_params(
          |Unknown cursor: { request->get_cursor( ) }| ) ##NO_TEXT.
      ENDIF.
      DATA template_page2 TYPE REF TO zcl_mcp2_resp_list_res_tmpls.
      template_page2 = NEW zcl_mcp2_resp_list_res_tmpls( ).
      template_page2->add_template( VALUE #( uri_template = `mcp2://page2/{name}`
                                             name         = `page2-template` ) ) ##NO_TEXT.
      result = template_page2.
      RETURN.
    ENDIF.
    DATA response TYPE REF TO zcl_mcp2_resp_list_res_tmpls.
    response = NEW zcl_mcp2_resp_list_res_tmpls( ).
    response->add_template( VALUE #( uri_template = `mcp2://test/{name}`
                                     name         = `test-by-name`
                                     title        = `Test resource by name`
                                     description  = `Template for test resources`
                                     mime_type    = `text/plain` ) ) ##NO_TEXT.
    response->set_next_cursor( `templates-page2` ) ##NO_TEXT.
    result = response.
  ENDMETHOD.

  METHOD zif_mcp2_server~prompts_list.
    IF request->has_cursor( ) = abap_true.
      IF request->get_cursor( ) <> `prompts-page2` ##NO_TEXT.
        zcx_mcp2_error=>raise_invalid_params(
          |Unknown cursor: { request->get_cursor( ) }| ) ##NO_TEXT.
      ENDIF.
      DATA prompt_page2 TYPE REF TO zcl_mcp2_resp_list_prompts.
      prompt_page2 = NEW zcl_mcp2_resp_list_prompts( ).
      prompt_page2->add_prompt( VALUE #( name = `page2-prompt` ) ) ##NO_TEXT.
      result = prompt_page2.
      RETURN.
    ENDIF.
    DATA response TYPE REF TO zcl_mcp2_resp_list_prompts.
    response = NEW zcl_mcp2_resp_list_prompts( ).
    response->add_prompt( VALUE #( name        = `simple`
                                   title       = `Simple`
                                   description = `A simple test prompt with no arguments` ) ) ##NO_TEXT.
    response->add_prompt(
        VALUE #( name        = `with_args`
                 title       = `With Arguments`
                 description = `A prompt with required and optional arguments`
                 arguments   = VALUE #(
                     ( name = `topic` description = `Topic to explain` required = abap_true )
                     ( name = `style` description = `Explanation style (default: concise)` required = abap_false )
                 ) ) ) ##NO_TEXT.
    response->add_prompt( VALUE #( name        = `elicit_prompt`
                                   title       = `Elicit Prompt`
                                   description = `Returns inputRequired on first call - exercises the framework era/capability gates for prompts/get.` ) ) ##NO_TEXT.
    response->set_next_cursor( `prompts-page2` ) ##NO_TEXT.
    result = response.
  ENDMETHOD.

  METHOD zif_mcp2_server~prompts_get.
    DATA response TYPE REF TO zcl_mcp2_resp_get_prompt.
    response = NEW zcl_mcp2_resp_get_prompt( ).

    CASE request->get_name( ).
      WHEN `simple` ##NO_TEXT.
        response->set_description( `A simple test prompt` ) ##NO_TEXT.
        response->add_user_text( `This is a simple test prompt.` ) ##NO_TEXT.

      WHEN `elicit_prompt` ##NO_TEXT.
        IF request->is_retry( ) = abap_true.
          DATA(elicit) = request->try_get_input_response( `topic` ).
          IF elicit IS NOT BOUND.
            zcx_mcp2_error=>raise_invalid_params(
              `Retry carried no answer for the 'topic' input request.` ) ##NO_TEXT.
          ENDIF.
          response->set_description( `Elicited prompt` ) ##NO_TEXT.
          response->add_user_text(
            |Prompt continued for { elicit->get_string( `topic` ) }. State: { request->get_request_state( ) }| ) ##NO_TEXT.
          result = response.
          RETURN.
        ENDIF.
        " Deliberately NOT gated on supports_input_required/elicitation:
        " the framework must reject this for legacy clients (-32600) and for
        " modern clients without the elicitation capability (-32021).
        DATA ep_schema TYPE REF TO zcl_mcp2_elicit_schema.
        ep_schema = NEW zcl_mcp2_elicit_schema( ).
        ep_schema->add_string( name     = `topic`
                               title    = `Topic`
                               required = abap_true ) ##NO_TEXT.
        DATA ep_input TYPE REF TO zcl_mcp2_input_elicitation.
        ep_input = NEW zcl_mcp2_input_elicitation( ).
        ep_input->set_form( message          = `Which topic should the prompt cover?`
                            requested_schema = ep_schema ) ##NO_TEXT.
        DATA ep_ir TYPE REF TO zcl_mcp2_resp_input_req.
        ep_ir = NEW zcl_mcp2_resp_input_req( ).
        ep_ir->set_request_state( `prompt-state-1`
              )->add_request( request_key = `topic`
                              input       = ep_input ) ##NO_TEXT.
        result = ep_ir.
        RETURN.

      WHEN `with_args` ##NO_TEXT.
        " Keep the handler consistent with prompts/list, where topic is
        " advertised as required.
        DATA(topic) = request->require_arg_string( `topic` ) ##NO_TEXT.
        DATA(style) = request->get_arg_string_or( name          = `style`
                                                  default_value = `concise` ) ##NO_TEXT.
        response->set_description( `An explanatory prompt` ) ##NO_TEXT.
        response->add_user_text( |Explain { topic } in a { style } style.| ) ##NO_TEXT.

      WHEN OTHERS.
        zcx_mcp2_error=>raise_invalid_params(
          |Unknown prompt: { request->get_name( ) }| ) ##NO_TEXT.
    ENDCASE.

    result = response.
  ENDMETHOD.

  METHOD zif_mcp2_server~completions_complete.
    DATA response TYPE REF TO zcl_mcp2_resp_complete.
    response = NEW zcl_mcp2_resp_complete( ).

    DATA(prefix) = request->get_argument_value( ).
    DATA(ref_name) = request->get_ref_name( ).
    DATA(arg_name) = request->get_argument_name( ).
    DATA(ref_type) = request->get_ref_type( ).

    " Prompt: with_args/topic -> ABAP, MCP, AI (prefix-filtered)
    IF ref_type = `ref/prompt` AND ref_name = `with_args` AND arg_name = `topic`.
      DATA topics TYPE STANDARD TABLE OF string WITH EMPTY KEY.
      APPEND `ABAP` TO topics.
      APPEND `MCP` TO topics.
      APPEND `AI` TO topics.
      LOOP AT topics INTO DATA(t).
        IF prefix IS INITIAL OR t CP |{ prefix }*|.
          response->add_value( t ).
        ENDIF.
      ENDLOOP.
      response->set_total( lines( topics ) ).
      response->set_has_more( abap_false ).
    ENDIF.

    " Resource template: name argument -> text, json (prefix-filtered)
    IF ref_type = `ref/resource` AND arg_name = `name`.
      DATA names TYPE STANDARD TABLE OF string WITH EMPTY KEY.
      APPEND `text` TO names.
      APPEND `json` TO names.
      LOOP AT names INTO DATA(n).
        IF prefix IS INITIAL OR n CP |{ prefix }*|.
          response->add_value( n ).
        ENDIF.
      ENDLOOP.
      response->set_total( lines( names ) ).
      response->set_has_more( abap_false ).
    ENDIF.

    result = response.
  ENDMETHOD.

  METHOD zif_mcp2_server~tasks_update.
    DATA tu_responses TYPE REF TO zif_mcp2_ajson.
    tu_responses = request->get_input_responses( ).
    zcl_mcp2_tasks=>consume_update(
      task_id         = request->get_task_id( )
      input_responses = tu_responses ).
    " Unknown-only updates are acknowledged but must not make application
    " progress. The persistence layer remains responsible for retaining the
    " still-outstanding request and input_required status.
    IF tu_responses->exists( '/confirm' ) = abap_false.
      result = NEW zcl_mcp2_resp_empty( ).
      RETURN.
    ENDIF.
    DATA tu_payload TYPE REF TO zcl_mcp2_resp_task_payload.
    tu_payload = NEW zcl_mcp2_resp_task_payload( ).
    tu_payload->add_text( `input received and processed` ) ##NO_TEXT.
    zcl_mcp2_tasks=>complete( task_id = request->get_task_id( ) result = tu_payload ).
    result = NEW zcl_mcp2_resp_empty( ).
  ENDMETHOD.

  METHOD build_echo_schema.
    DATA builder TYPE REF TO zcl_mcp2_schema_builder.
    builder = NEW zcl_mcp2_schema_builder( ).
    " message is optional: the handler falls back to a default text, and
    " catalog validation must allow the no-argument call.
    builder->add_string( name         = `message`
                         description  = `Message to echo`
                         x_mcp_header = `Message` ) ##NO_TEXT.
    result = builder->to_json( ).
  ENDMETHOD.

  METHOD build_structured_output_schema.
    DATA builder TYPE REF TO zcl_mcp2_schema_builder.
    builder = NEW zcl_mcp2_schema_builder( ).
    builder->add_integer( name        = `value`
                          description = `A numeric value`
                          required    = abap_true ) ##NO_TEXT.
    builder->add_string( name         = `label`
                         description  = `A label`
                         required     = abap_true ) ##NO_TEXT.
    result = builder->to_json( ).
  ENDMETHOD.

  METHOD build_typed_args_schema.
    " String / integer / boolean, all header-mirrored - the battery for
    " Mcp-Param value handling (base64, numeric compare, lowercase booleans).
    DATA builder TYPE REF TO zcl_mcp2_schema_builder.
    builder = NEW zcl_mcp2_schema_builder( ).
    builder->add_string( name         = `label`
                         description  = `A string argument`
                         x_mcp_header = `Label` ) ##NO_TEXT.
    builder->add_integer( name         = `count`
                          description  = `An integer argument`
                          x_mcp_header = `Count` ) ##NO_TEXT.
    builder->add_boolean( name         = `flag`
                          description  = `A boolean argument`
                          x_mcp_header = `Flag` ) ##NO_TEXT.
    result = builder->to_json( ).
  ENDMETHOD.

  METHOD build_dup_hdr_schema.
    " Deliberately broken: header suffixes differing only in case must be
    " rejected by the dispatcher with -32602.
    DATA builder TYPE REF TO zcl_mcp2_schema_builder.
    builder = NEW zcl_mcp2_schema_builder( ).
    builder->add_string( name         = `first`
                         x_mcp_header = `Dup` ) ##NO_TEXT.
    builder->add_string( name         = `second`
                         x_mcp_header = `dup` ) ##NO_TEXT.
    result = builder->to_json( ).
  ENDMETHOD.

ENDCLASS.
